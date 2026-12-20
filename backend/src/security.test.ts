import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, newOpaqueToken, sha256, signSession, verifyPassword, verifySession } from "./security.js";

test("password hashes verify without storing the original password", async () => {
  const hash = await hashPassword("long-and-unique-passphrase");
  assert.notEqual(hash, "long-and-unique-passphrase");
  assert.equal(await verifyPassword("long-and-unique-passphrase", hash), true);
  assert.equal(await verifyPassword("incorrect-passphrase", hash), false);
});

test("session signature covers the user and version", () => {
  process.env.SESSION_SECRET = "unit-test-session-secret-with-more-than-32-characters";
  const token = signSession("test-user", 4);
  assert.deepEqual(verifySession(token), { userId: "test-user", version: 4 });
  assert.equal(verifySession(`${token.slice(0, -1)}x`), null);
});

test("opaque pairing tokens are unpredictable and hashed before storage", () => {
  const token = newOpaqueToken();
  assert.ok(token.length >= 40);
  assert.notEqual(sha256(token), token);
});
