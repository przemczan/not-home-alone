import { randomBytes } from "node:crypto";
import { hash, parseOptions, verify, type Options } from "@node-rs/argon2";
import { ConcurrencyLimit } from "../../../../platform/concurrency-limit.ts";
import { PasswordHashingBusy, type PasswordHasher } from "../../ports/password-hasher.ts";

/**
 * argon2id with OWASP's minimum, m = 19 MiB, t = 2, p = 1, chosen for the 2 GB Raspberry Pi the
 * instance may run on (docs/architecture/decisions/0001-minimum-target-server.md): a stronger
 * setting would let a few sign-ins at once starve it of memory.
 */
export const passwordHashingOptions = {
  // The algorithm is @node-rs/argon2's default, argon2id.
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const satisfies Options;

/** @node-rs/argon2's `Algorithm.Argon2id`: a const enum, which type stripping can't import. */
const ARGON2ID = 2;
/** At most two hashes at once keep the memory hashing takes under about 40 MiB. */
export const HASHING_CONCURRENCY = 2;
export const HASHING_QUEUE_TIMEOUT_MS = 5000;

/** Stores passwords as argon2id PHC strings, at most {@link HASHING_CONCURRENCY} hashes at a time. */
export class Argon2PasswordHasher implements PasswordHasher {
  readonly #limit: ConcurrencyLimit;
  #dummy: Promise<string> | undefined;

  constructor(
    limit = new ConcurrencyLimit(
      HASHING_CONCURRENCY,
      HASHING_QUEUE_TIMEOUT_MS,
      (retryAfterSeconds) => new PasswordHashingBusy(retryAfterSeconds),
    ),
  ) {
    this.#limit = limit;
  }

  hash(password: string): Promise<string> {
    // @node-rs/argon2 makes each hash's 16-byte random salt.
    return this.#limit.run(() => hash(password, passwordHashingOptions));
  }

  verify(passwordHash: string, password: string): Promise<boolean> {
    return this.#limit.run(async () => {
      try {
        return await verify(passwordHash, password);
      } catch {
        // A stored hash that can't be read matches no password.
        return false;
      }
    });
  }

  async verifyDummy(password: string): Promise<void> {
    // Made once, lazily; a failed attempt (the server was busy) is made again next time.
    this.#dummy ??= this.hash(randomBytes(32).toString("base64url")).catch((error: unknown) => {
      this.#dummy = undefined;
      throw error;
    });
    await this.verify(await this.#dummy, password);
  }

  needsRehash(passwordHash: string): boolean {
    try {
      const stored = parseOptions(passwordHash);
      const algorithm: number = stored.algorithm;
      return (
        algorithm !== ARGON2ID ||
        stored.memoryCost !== passwordHashingOptions.memoryCost ||
        stored.timeCost !== passwordHashingOptions.timeCost ||
        stored.parallelism !== passwordHashingOptions.parallelism ||
        stored.outputLen !== passwordHashingOptions.outputLen
      );
    } catch {
      return true;
    }
  }
}
