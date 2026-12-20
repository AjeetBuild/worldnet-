import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

const portServer = createServer();
await new Promise((resolve, reject) => {
  portServer.once("error", reject);
  portServer.listen(0, "127.0.0.1", resolve);
});
const address = portServer.address();
if (!address || typeof address === "string") throw new Error("Unable to allocate an API test port.");
const port = address.port;
await new Promise((resolve, reject) => portServer.close((error) => error ? reject(error) : resolve()));

const server = spawn(process.execPath, ["dist/index.js"], {
  cwd: new URL("..", import.meta.url),
  env: { ...process.env, PORT: String(port), NODE_ENV: "development", REQUIRE_EMAIL_VERIFICATION: "false" },
  stdio: ["ignore", "ignore", "pipe"],
});
let serverError = "";
server.stderr.setEncoding("utf8");
server.stderr.on("data", (chunk) => { serverError += chunk; });
const base = `http://127.0.0.1:${port}/api`;

async function call(path, { method = "GET", body, cookie } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? undefined : await response.json();
  return { response, data, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

async function waitForHealth() {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`API process exited with status ${server.exitCode}.\n${serverError}`);
    try {
      const { response } = await call("/health");
      if (response.ok) return;
    } catch {
      await delay(200);
    }
  }
  throw new Error("API did not become healthy.");
}

async function signup(name, suffix) {
  const email = `${name}-${suffix}@example.test`;
  const { response, data, cookie } = await call("/auth/signup", {
    method: "POST",
    body: { email, password: "WorldNet-Long-Passphrase-2030", displayName: name },
  });
  assert.equal(response.status, 201, JSON.stringify(data));
  assert.ok(cookie);
  return { email, cookie };
}

try {
  await waitForHealth();
  const suffix = randomUUID();
  const host = await signup("host", suffix);
  const guest = await signup("guest", suffix);
  const qrGuest = await signup("qr-guest", suffix);
  const hostDevice = randomUUID();
  const guestDevice = randomUUID();
  const qrGuestDevice = randomUUID();

  for (const [user, deviceId, name] of [
    [host, hostDevice, "Host browser"],
    [guest, guestDevice, "Guest browser"],
    [qrGuest, qrGuestDevice, "QR guest browser"],
  ]) {
    const registered = await call("/devices", {
      method: "POST",
      cookie: user.cookie,
      body: { deviceId, name, platform: "web" },
    });
    assert.equal(registered.response.status, 201, JSON.stringify(registered.data));
  }

  const codeResult = await call("/pairing/code", {
    method: "POST",
    cookie: host.cookie,
    body: { deviceId: hostDevice },
  });
  assert.equal(codeResult.response.status, 200);
  assert.match(codeResult.data.code, /^\d{8}$/);

  const request = await call("/pairing/requests", {
    method: "POST",
    cookie: guest.cookie,
    body: { deviceId: guestDevice, code: codeResult.data.code },
  });
  assert.equal(request.response.status, 201, JSON.stringify(request.data));
  assert.equal((await call("/pairing/requests", { cookie: host.cookie })).data.requests.length, 1);

  const approval = await call(`/pairing/requests/${request.data.request.id}/respond`, {
    method: "POST",
    cookie: host.cookie,
    body: { decision: "approve" },
  });
  assert.equal(approval.response.status, 200);
  assert.equal((await call("/connections", { cookie: guest.cookie })).data.connections.length, 1);

  const replay = await call("/pairing/requests", {
    method: "POST",
    cookie: guest.cookie,
    body: { deviceId: guestDevice, code: codeResult.data.code },
  });
  assert.equal(replay.response.status, 404);
  const qrReplay = await call("/pairing/requests", {
    method: "POST",
    cookie: guest.cookie,
    body: { deviceId: guestDevice, qrToken: codeResult.data.qrToken },
  });
  assert.equal(qrReplay.response.status, 404);

  const qrCode = await call("/pairing/code", {
    method: "POST",
    cookie: host.cookie,
    body: { deviceId: hostDevice },
  });
  const qrRequest = await call("/pairing/requests", {
    method: "POST",
    cookie: qrGuest.cookie,
    body: { deviceId: qrGuestDevice, qrToken: qrCode.data.qrToken },
  });
  assert.equal(qrRequest.response.status, 201);
  const qrApproval = await call(`/pairing/requests/${qrRequest.data.request.id}/respond`, {
    method: "POST",
    cookie: host.cookie,
    body: { decision: "approve" },
  });
  assert.equal(qrApproval.response.status, 200);

  const tunnel = await call("/tunnel/status", { cookie: guest.cookie });
  assert.equal(tunnel.data.configured, false);
  assert.equal(tunnel.data.message, "VPN Infrastructure Not Configured");
  assert.equal((await call("/tunnel/share/start", { method: "POST", cookie: host.cookie })).response.status, 503);
  assert.equal((await call("/admin/overview", { cookie: guest.cookie })).response.status, 403);

  const forgot = await call("/auth/forgot-password", {
    method: "POST",
    body: { email: host.email },
  });
  assert.ok(forgot.data.developmentResetToken);
  const reset = await call("/auth/reset-password", {
    method: "POST",
    body: { token: forgot.data.developmentResetToken, password: "WorldNet-New-Long-Passphrase-2031" },
  });
  assert.equal(reset.response.status, 200);
  assert.equal((await call("/devices", { cookie: host.cookie })).response.status, 401);
  assert.equal((await call("/auth/login", {
    method: "POST",
    body: { email: host.email, password: "WorldNet-New-Long-Passphrase-2031" },
  })).response.status, 200);

  console.log("API integration passed: accounts, devices, code/QR pairing, approval, one-use codes, RBAC, tunnel status, password reset, and session revocation.");
} finally {
  server.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => server.once("exit", resolve)),
    delay(5_000),
  ]);
  if (server.exitCode === null) server.kill("SIGKILL");
}
