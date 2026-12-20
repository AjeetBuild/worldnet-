import assert from "node:assert/strict";
import test from "node:test";
import { createPairingCode } from "./pairing-code.js";

test("pairing codes are eight decimal digits, including leading zeroes", () => {
  for (let index = 0; index < 100; index += 1) {
    assert.match(createPairingCode(), /^\d{8}$/);
  }
});
