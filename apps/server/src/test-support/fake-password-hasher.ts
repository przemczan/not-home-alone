import { createHash } from "node:crypto";
import type { PasswordHasher } from "../modules/accounts/index.ts";

const PREFIX = "$fake-sha256$";

/**
 * A fast stand-in for the argon2id hasher, for route tests: a PHC-like string of the password's
 * SHA-256. Never secure; never outside tests.
 */
export class FakePasswordHasher implements PasswordHasher {
  /** How many times each method ran, for tests that check the work done. */
  readonly calls = { hash: 0, verify: 0, verifyDummy: 0 };

  async hash(password: string): Promise<string> {
    this.calls.hash += 1;
    return PREFIX + digest(password);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    this.calls.verify += 1;
    return passwordHash === PREFIX + digest(password);
  }

  async verifyDummy(_password: string): Promise<void> {
    this.calls.verifyDummy += 1;
  }

  needsRehash(passwordHash: string): boolean {
    return !passwordHash.startsWith(PREFIX);
  }
}

function digest(password: string): string {
  return createHash("sha256").update(password, "utf8").digest("hex");
}
