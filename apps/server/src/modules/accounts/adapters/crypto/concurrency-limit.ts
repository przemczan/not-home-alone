import { PasswordHashingBusy } from "../../ports/password-hasher.ts";

/**
 * Runs at most `concurrency` tasks at once; the others wait in order, each at most `queueTimeoutMs`,
 * then fail with {@link PasswordHashingBusy}.
 */
export class ConcurrencyLimit {
  readonly #concurrency: number;
  readonly #queueTimeoutMs: number;
  readonly #waiting: (() => void)[] = [];
  #running = 0;

  constructor(concurrency: number, queueTimeoutMs: number) {
    this.#concurrency = concurrency;
    this.#queueTimeoutMs = queueTimeoutMs;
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
        reject(new PasswordHashingBusy(Math.ceil(this.#queueTimeoutMs / 1000)));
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
