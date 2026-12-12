import { createHash, randomBytes } from "node:crypto";
import type { TokenGenerator } from "../../ports/token-generator.ts";

const TOKEN_BYTES = 32;

/** 32 random bytes as base64url, stored as their SHA-256. */
export class RandomTokenGenerator implements TokenGenerator {
  newToken(): string {
    return randomBytes(TOKEN_BYTES).toString("base64url");
  }

  hashOf(token: string): Uint8Array {
    return createHash("sha256").update(token, "utf8").digest();
  }
}
