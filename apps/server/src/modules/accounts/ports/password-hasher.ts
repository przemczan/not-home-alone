/** Thrown when a hash had to wait too long for its turn; the caller tries again later. */
export class PasswordHashingBusy extends Error {
  override readonly name = "PasswordHashingBusy";
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("The server is busy checking other passwords.");
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Hashes and checks passwords; each call may throw {@link PasswordHashingBusy}. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /** False for a wrong password and for a stored hash that can't be read. */
  verify(passwordHash: string, password: string): Promise<boolean>;
  /** Checks against a dummy hash, so an unknown member takes as long as a wrong password. */
  verifyDummy(password: string): Promise<void>;
  /** Whether a stored hash was made with other parameters than the current ones. */
  needsRehash(passwordHash: string): boolean;
}
