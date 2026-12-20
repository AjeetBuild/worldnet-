import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { pool, connectServices, redis } from "./db.js";
import { createPairingCode } from "./pairing-code.js";
import { hashPassword, newOpaqueToken, sha256, signSession, verifyPassword, verifySession } from "./security.js";

const app = express();
const port = Number(process.env.PORT ?? 3000);
const production = process.env.NODE_ENV === "production";
const requireVerification = process.env.REQUIRE_EMAIL_VERIFICATION === "true";
const cookieName = "worldnet_session";

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(cors({ origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "16kb" }));

function setSessionCookie(res: Response, userId: string, version: number) {
  const attributes = [`${cookieName}=${signSession(userId, version)}`, "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=604800"];
  if (production) attributes.push("Secure");
  res.setHeader("Set-Cookie", attributes.join("; "));
}

function clearSessionCookie(res: Response) {
  const attributes = [`${cookieName}=`, "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=0"];
  if (production) attributes.push("Secure");
  res.setHeader("Set-Cookie", attributes.join("; "));
}

function cookieValue(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return raw ? raw.slice(name.length + 1) : undefined;
}

function validEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 12 && value.length <= 128;
}

function validDeviceId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validId(value: unknown): value is string {
  return validDeviceId(value);
}

function fail(res: Response, status: number, error: string) {
  return res.status(status).json({ error });
}

async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const token = cookieValue(req, cookieName);
    const session = token ? verifySession(token) : null;
    if (!session) return fail(res, 401, "Please sign in to continue.");
    const result = await pool.query("SELECT id, email, role, session_version FROM users WHERE id = $1", [session.userId]);
    if (!result.rowCount || result.rows[0].session_version !== session.version) return fail(res, 401, "Please sign in to continue.");
    req.user = result.rows[0] as Request["user"];
    next();
  } catch (error) {
    next(error);
  }
}

async function consumeRateLimit(scope: string, identity: string, limit: number, windowSeconds: number) {
  const key = `rate:${scope}:${sha256(identity)}`;
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, windowSeconds);
  return count <= limit;
}

async function getActiveDevice(deviceId: unknown, userId: string) {
  if (!validDeviceId(deviceId)) return null;
  const result = await pool.query(
    "SELECT id, user_id FROM devices WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL",
    [deviceId, userId],
  );
  return result.rows[0] as { id: string; user_id: string } | undefined;
}

async function writeAudit(userId: string | undefined, action: string, subjectId?: string) {
  await pool.query("INSERT INTO audit_logs(actor_user_id, action, subject_id) VALUES ($1, $2, $3)", [
    userId ?? null,
    action,
    subjectId ?? null,
  ]);
}

app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  await redis.ping();
  res.json({ status: "ok" });
});

app.post("/api/auth/signup", async (req, res, next) => {
  try {
    if (!(await consumeRateLimit("signup", req.ip ?? "unknown", 10, 3600))) return fail(res, 429, "Too many signup attempts. Try again later.");
    const { email, password, displayName } = req.body as Record<string, unknown>;
    if (!validEmail(email) || !validPassword(password) || typeof displayName !== "string" || displayName.trim().length < 1 || displayName.trim().length > 80) {
      return fail(res, 400, "Enter a valid email, a password of at least 12 characters, and a name.");
    }
    const verificationToken = newOpaqueToken();
    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      `INSERT INTO users(email, password_hash, display_name, verification_token_hash, verification_expires_at)
       VALUES (lower($1), $2, $3, $4, now() + interval '24 hours')
       RETURNING id, email, display_name, role, email_verified_at, session_version`,
      [email.trim(), passwordHash, displayName.trim(), sha256(verificationToken)],
    );
    const user = result.rows[0];
    if (!requireVerification) setSessionCookie(res, user.id, user.session_version);
    await writeAudit(user.id, "auth.signup");
    res.status(201).json({
      user,
      ...(requireVerification ? {} : { sessionReady: true }),
      ...(!production ? { developmentVerificationToken: verificationToken } : {}),
    });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") return fail(res, 409, "An account with this email already exists.");
    next(error);
  }
});

app.post("/api/auth/verify-email", async (req, res, next) => {
  try {
    const token = req.body?.token;
    if (typeof token !== "string" || token.length > 200) return fail(res, 400, "Invalid verification link.");
    const result = await pool.query(
      `UPDATE users SET email_verified_at = now(), verification_token_hash = NULL, verification_expires_at = NULL, updated_at = now()
       WHERE verification_token_hash = $1 AND verification_expires_at > now()
       RETURNING id, email, display_name, role, email_verified_at, session_version`,
      [sha256(token)],
    );
    if (!result.rowCount) return fail(res, 400, "This verification link is invalid or expired.");
    setSessionCookie(res, result.rows[0].id, result.rows[0].session_version);
    await writeAudit(result.rows[0].id, "auth.email_verified");
    res.json({ user: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    if (!(await consumeRateLimit("login", req.ip ?? "unknown", 10, 600))) return fail(res, 429, "Too many sign-in attempts. Try again in a few minutes.");
    const { email, password } = req.body as Record<string, unknown>;
    if (!validEmail(email) || typeof password !== "string" || password.length > 128) return fail(res, 400, "Enter a valid email and password.");
    const result = await pool.query(
      "SELECT id, email, display_name, role, email_verified_at, password_hash, session_version FROM users WHERE email = lower($1)",
      [email.trim()],
    );
    const user = result.rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) return fail(res, 401, "Email or password is incorrect.");
    if (requireVerification && !user.email_verified_at) return fail(res, 403, "Verify your email before signing in.");
    setSessionCookie(res, user.id, user.session_version);
    await writeAudit(user.id, "auth.login");
    res.json({ user: { id: user.id, email: user.email, display_name: user.display_name, role: user.role } });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", authenticate, async (req, res, next) => {
  try {
    await pool.query("UPDATE users SET session_version = session_version + 1 WHERE id = $1", [req.user!.id]);
    clearSessionCookie(res);
    await writeAudit(req.user?.id, "auth.logout");
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/forgot-password", async (req, res, next) => {
  try {
    if (!(await consumeRateLimit("password-reset", req.ip ?? "unknown", 5, 3600))) return fail(res, 429, "Too many reset attempts. Try again later.");
    const email = req.body?.email;
    if (!validEmail(email)) return fail(res, 400, "Enter a valid email address.");
    const token = newOpaqueToken();
    const result = await pool.query(
      `UPDATE users SET reset_token_hash = $1, reset_expires_at = now() + interval '30 minutes', updated_at = now()
       WHERE email = lower($2) RETURNING id`,
      [sha256(token), email.trim()],
    );
    res.json({
      message: "If this account exists, password reset instructions will be sent.",
      ...(!production && result.rowCount ? { developmentResetToken: token } : {}),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/reset-password", async (req, res, next) => {
  try {
    const { token, password } = req.body as Record<string, unknown>;
    if (typeof token !== "string" || token.length > 200 || !validPassword(password)) return fail(res, 400, "Provide a valid reset link and a password of at least 12 characters.");
    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      `UPDATE users SET password_hash = $1, reset_token_hash = NULL, reset_expires_at = NULL,
       session_version = session_version + 1, updated_at = now()
       WHERE reset_token_hash = $2 AND reset_expires_at > now() RETURNING id`,
      [passwordHash, sha256(token)],
    );
    if (!result.rowCount) return fail(res, 400, "This reset link is invalid or expired.");
    await writeAudit(result.rows[0].id, "auth.password_reset");
    res.json({ message: "Password updated. Please sign in again." });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/me", authenticate, async (req, res) => {
  const result = await pool.query(
    "SELECT id, email, display_name, role, email_verified_at, created_at FROM users WHERE id = $1",
    [req.user!.id],
  );
  res.json({ user: result.rows[0] });
});

app.patch("/api/profile", authenticate, async (req, res, next) => {
  try {
    const displayName = req.body?.displayName;
    if (typeof displayName !== "string" || displayName.trim().length < 1 || displayName.trim().length > 80) return fail(res, 400, "Name must be between 1 and 80 characters.");
    const result = await pool.query(
      "UPDATE users SET display_name = $1, updated_at = now() WHERE id = $2 RETURNING id, email, display_name, role",
      [displayName.trim(), req.user!.id],
    );
    res.json({ user: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

app.use("/api", authenticate);

app.post("/api/devices", async (req, res, next) => {
  try {
    const { deviceId, name, platform } = req.body as Record<string, unknown>;
    if (!validDeviceId(deviceId) || typeof name !== "string" || name.trim().length < 1 || name.trim().length > 80 || !["web", "android"].includes(String(platform))) {
      return fail(res, 400, "Invalid device registration.");
    }
    const result = await pool.query(
      `INSERT INTO devices(id, user_id, name, platform)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, last_seen_at = now()
       WHERE devices.user_id = EXCLUDED.user_id AND devices.revoked_at IS NULL
       RETURNING id, name, platform, last_seen_at, created_at`,
      [deviceId, req.user!.id, name.trim(), platform],
    );
    if (!result.rowCount) return fail(res, 409, "This device identity is already registered or has been revoked.");
    res.status(201).json({ device: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

app.get("/api/devices", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, name, platform, last_seen_at, created_at FROM devices WHERE user_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC",
      [req.user!.id],
    );
    res.json({ devices: result.rows });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/devices/:id", async (req, res, next) => {
  const client = await pool.connect();
  try {
    if (!validId(req.params.id)) return fail(res, 400, "Invalid device identifier.");
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE devices SET revoked_at = now()
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id`,
      [req.params.id, req.user!.id],
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return fail(res, 404, "Device not found.");
    }
    await client.query(
      `UPDATE connections SET status = 'revoked', revoked_at = now()
       WHERE status = 'authorized' AND (host_device_id = $1 OR client_device_id = $1)`,
      [req.params.id],
    );
    await client.query("COMMIT");
    await writeAudit(req.user!.id, "device.revoked", req.params.id);
    res.status(204).end();
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    next(error);
  } finally {
    client.release();
  }
});

app.post("/api/pairing/code", async (req, res, next) => {
  try {
    const { deviceId } = req.body as Record<string, unknown>;
    const device = await getActiveDevice(deviceId, req.user!.id);
    if (!device) return fail(res, 404, "Register an active device before generating a pairing code.");
    const grantId = newOpaqueToken();
    const target = JSON.stringify({ userId: req.user!.id, deviceId });
    let code: string | undefined;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = createPairingCode();
      const stored = await redis.set(`pair:code:${candidate}`, grantId, { EX: 600, NX: true });
      if (stored === "OK") {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error("Unable to allocate a unique pairing code.");
    const qrToken = newOpaqueToken();
    const tokenHash = sha256(qrToken);
    await redis.set(`pair:grant:${grantId}`, target, { EX: 600 });
    await redis.set(`pair:token:${tokenHash}`, grantId, { EX: 600 });
    await redis.set(`pair:grant-code:${grantId}`, code, { EX: 600 });
    await redis.set(`pair:grant-token:${grantId}`, tokenHash, { EX: 600 });
    res.json({ code, qrToken, expiresInSeconds: 600 });
  } catch (error) {
    next(error);
  }
});

app.post("/api/pairing/requests", async (req, res, next) => {
  try {
    const { deviceId, code, qrToken } = req.body as Record<string, unknown>;
    const requester = await getActiveDevice(deviceId, req.user!.id);
    if (!requester) return fail(res, 404, "Register an active device before requesting a connection.");
    if (!(await consumeRateLimit("pairing", req.ip ?? "unknown", 10, 60))) return fail(res, 429, "Too many pairing attempts. Try again in a minute.");

    let key: string | undefined;
    if (typeof code === "string" && /^\d{8}$/.test(code)) key = `pair:code:${code}`;
    else if (typeof qrToken === "string" && qrToken.length <= 200) key = `pair:token:${sha256(qrToken)}`;
    else return fail(res, 400, "Enter an eight-digit code or scan a valid pairing QR.");
    const grantId = await redis.getDel(key);
    if (!grantId) return fail(res, 404, "This pairing code has expired or was already used.");
    const consumed = await redis.set(`pair:used:${grantId}`, "1", { EX: 600, NX: true });
    if (!consumed) return fail(res, 404, "This pairing code has expired or was already used.");
    const payload = await redis.get(`pair:grant:${grantId}`);
    if (!payload) return fail(res, 404, "This pairing code has expired or was already used.");
    const target = JSON.parse(payload) as { userId: string; deviceId: string };
    const [grantCode, grantToken] = await Promise.all([
      redis.get(`pair:grant-code:${grantId}`),
      redis.get(`pair:grant-token:${grantId}`),
    ]);
    const grantKeys = [
      `pair:grant:${grantId}`,
      `pair:grant-code:${grantId}`,
      `pair:grant-token:${grantId}`,
      ...(grantCode ? [`pair:code:${grantCode}`] : []),
      ...(grantToken ? [`pair:token:${grantToken}`] : []),
    ];
    await redis.del(grantKeys);
    if (target.userId === req.user!.id) return fail(res, 400, "You cannot pair a device with itself.");
    const targetDevice = await getActiveDevice(target.deviceId, target.userId);
    if (!targetDevice) return fail(res, 410, "The device that created this code is no longer available.");
    const result = await pool.query(
      `INSERT INTO pairing_requests(requester_device_id, target_device_id, expires_at)
       VALUES ($1, $2, now() + interval '10 minutes')
       RETURNING id, status, expires_at, created_at`,
      [deviceId, target.deviceId],
    );
    await writeAudit(req.user!.id, "pairing.requested", result.rows[0].id);
    res.status(201).json({ request: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

app.get("/api/pairing/requests", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT p.id, p.status, p.expires_at, p.created_at, d.id AS requester_device_id, d.name AS requester_device_name,
              u.email AS requester_email
       FROM pairing_requests p
       JOIN devices target ON target.id = p.target_device_id
       JOIN devices d ON d.id = p.requester_device_id
       JOIN users u ON u.id = d.user_id
       WHERE target.user_id = $1 AND target.revoked_at IS NULL AND d.revoked_at IS NULL
         AND p.status = 'pending' AND p.expires_at > now()
       ORDER BY p.created_at DESC`,
      [req.user!.id],
    );
    res.json({ requests: result.rows });
  } catch (error) {
    next(error);
  }
});

app.post("/api/pairing/requests/:id/respond", async (req, res, next) => {
  const client = await pool.connect();
  try {
    const requestId = req.params.id;
    const { decision } = req.body as Record<string, unknown>;
    if (!validId(requestId) || !["approve", "reject"].includes(String(decision))) return fail(res, 400, "Invalid pairing decision.");
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT p.id, p.requester_device_id, p.target_device_id
       FROM pairing_requests p JOIN devices target ON target.id = p.target_device_id
       JOIN devices requester ON requester.id = p.requester_device_id AND requester.revoked_at IS NULL
       WHERE p.id = $1 AND target.user_id = $2 AND target.revoked_at IS NULL
         AND p.status = 'pending' AND p.expires_at > now()
       FOR UPDATE`,
      [requestId, req.user!.id],
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return fail(res, 404, "This request is no longer pending or does not belong to you.");
    }
    if (decision === "approve") {
      const existing = await client.query(
        `SELECT c.id FROM connections c
         WHERE c.status = 'authorized' AND (
           (c.host_device_id = $1 AND c.client_device_id = $2)
           OR (c.host_device_id = $2 AND c.client_device_id = $1)
         )`,
        [result.rows[0].target_device_id, result.rows[0].requester_device_id],
      );
      if (existing.rowCount) {
        await client.query("ROLLBACK");
        return fail(res, 409, "These devices already have an authorized connection.");
      }
      await client.query(
        "INSERT INTO connections(host_device_id, client_device_id) VALUES ($1, $2)",
        [result.rows[0].target_device_id, result.rows[0].requester_device_id],
      );
    }
    await client.query("UPDATE pairing_requests SET status = $1, responded_at = now() WHERE id = $2", [
      decision === "approve" ? "approved" : "rejected",
      requestId,
    ]);
    await client.query("COMMIT");
    await writeAudit(req.user!.id, `pairing.${decision}d`, requestId);
    res.json({ status: decision === "approve" ? "approved" : "rejected" });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if ((error as { code?: string }).code === "23505") return fail(res, 409, "These devices already have an authorized connection.");
    next(error);
  } finally {
    client.release();
  }
});

app.get("/api/connections", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.status, c.created_at, host.name AS host_name, host.platform AS host_platform,
              host_user.email AS host_email, client.name AS client_name, client.platform AS client_platform,
              client_user.email AS client_email
       FROM connections c
       JOIN devices host ON host.id = c.host_device_id
       JOIN users host_user ON host_user.id = host.user_id
       JOIN devices client ON client.id = c.client_device_id
       JOIN users client_user ON client_user.id = client.user_id
       WHERE c.status = 'authorized' AND (host_user.id = $1 OR client_user.id = $1)
         AND host.revoked_at IS NULL AND client.revoked_at IS NULL
       ORDER BY c.created_at DESC`,
      [req.user!.id],
    );
    res.json({ connections: result.rows });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/connections/:id", async (req, res, next) => {
  try {
    if (!validId(req.params.id)) return fail(res, 400, "Invalid connection identifier.");
    const result = await pool.query(
      `UPDATE connections c SET status = 'revoked', revoked_at = now()
       WHERE c.id = $1 AND c.status = 'authorized'
         AND (EXISTS (SELECT 1 FROM devices d WHERE d.id = c.host_device_id AND d.user_id = $2)
           OR EXISTS (SELECT 1 FROM devices d WHERE d.id = c.client_device_id AND d.user_id = $2))
       RETURNING c.id`,
      [req.params.id, req.user!.id],
    );
    if (!result.rowCount) return fail(res, 404, "Connection not found.");
    await writeAudit(req.user!.id, "connection.revoked", req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get("/api/tunnel/status", async (_req, res) => {
  res.json({
    configured: false,
    state: "not_configured",
    message: "VPN Infrastructure Not Configured",
    uploadBytes: 0,
    downloadBytes: 0,
    measuredAt: null,
  });
});

app.post("/api/tunnel/share/start", async (_req, res) => fail(res, 503, "VPN Infrastructure Not Configured"));

app.get("/api/usage", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT COALESCE(SUM(t.bytes_up), 0)::text AS upload_bytes,
              COALESCE(SUM(t.bytes_down), 0)::text AS download_bytes
       FROM traffic_statistics t
       JOIN vpn_sessions s ON s.id = t.vpn_session_id
       JOIN connections c ON c.id = s.connection_id
       JOIN devices h ON h.id = c.host_device_id
       JOIN devices d ON d.id = c.client_device_id
       WHERE h.user_id = $1 OR d.user_id = $1`,
      [req.user!.id],
    );
    res.json({ configured: false, message: "VPN Infrastructure Not Configured", ...result.rows[0] });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/overview", async (req, res, next) => {
  try {
    if (req.user!.role !== "admin") return fail(res, 403, "Administrator access is required.");
    const [users, devices, tunnels, relays, audits] = await Promise.all([
      pool.query("SELECT count(*)::int AS total FROM users"),
      pool.query("SELECT count(*)::int AS total FROM devices WHERE revoked_at IS NULL"),
      pool.query("SELECT count(*)::int AS total FROM vpn_sessions WHERE status = 'active'"),
      pool.query("SELECT id, name, status, last_health_check_at FROM relay_servers ORDER BY name"),
      pool.query("SELECT action, subject_id, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 50"),
    ]);
    res.json({
      users: users.rows[0].total,
      devices: devices.rows[0].total,
      activeTunnels: tunnels.rows[0].total,
      relays: relays.rows,
      auditLog: audits.rows,
      tunnelMessage: "VPN Infrastructure Not Configured",
    });
  } catch (error) {
    next(error);
  }
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error("API request failed:", error instanceof Error ? error.message : "Unknown error");
  if (res.headersSent) return;
  res.status(500).json({ error: "The request could not be completed. Please try again." });
});

await connectServices();
const server = app.listen(port, () => console.log(`WorldNet API listening on port ${port}`));

async function shutdown() {
  server.close();
  await Promise.all([pool.end(), redis.quit()]);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
