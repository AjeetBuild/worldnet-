import { randomInt } from "node:crypto";

export function createPairingCode(): string {
  return randomInt(0, 100_000_000).toString().padStart(8, "0");
}
