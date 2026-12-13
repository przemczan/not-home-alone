import { PasswordHashingBusy } from "../ports/password-hasher.ts";

/** The error a task fails with once it waited too long, told when to try again. */
export type BusyError = (retryAfterSeconds: number) => Error;

/**
 * Runs at most `concurrency` tasks at once; the others wait in order, each at most `queueTimeoutMs`,
 * then fail with `busy`'s error, {@link PasswordHashingBusy} by default.
 */
export class ConcurrencyLimit {
  readonly #concurrency: number;
  readonly #queueTimeoutMs: number;
  readonly #busy: BusyError;
  readonly #waiting: (() => void)[] = [];
  #running = 0;

  constructor(
    concurrency: number,
    queueTimeoutMs: number,
    busy: BusyError = (retryAfterSeconds) => new PasswordHashingBusy(retryAfterSeconds),
  ) {
    this.#concurrency = concurrency;
    this.#queueTimeoutMs = queueTimeoutMs;
    this.#busy = busy;
  }

  async run<Result>(task: () => Promise<Result>): Promise<Result> {
    await this.#slot();
    try {
      return await task();
    } finally {
      this.#release();
    }
  }

  #slot(): Promise<void> {
    if (this.#running < this.#concurrency) {
      this.#running += 1;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const start = (): void => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.#waiting.splice(this.#waiting.indexOf(start), 1);
        reject(this.#busy(Math.ceil(this.#queueTimeoutMs / 1000)));
      }, this.#queueTimeoutMs);
      this.#waiting.push(start);
    });
  }

  /** A finished task hands its slot straight to the next waiter, so the count stays the same. */
  #release(): void {
    const next = this.#waiting.shift();
    if (next === undefined) this.#running -= 1;
    else next();
  }
}
