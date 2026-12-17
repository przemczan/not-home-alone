import type { Logger } from "../logger.ts";

export type SendJob = () => Promise<void>;

export interface SendQueueOptions {
  /** What it sends, in its logs, such as `push` or `email`. */
  readonly name: string;
  readonly logger: Logger;
  /** How many jobs run at once. */
  readonly concurrency: number;
  /** How many jobs may wait; once full, the oldest waiting one is dropped. */
  readonly limit: number;
}

/**
 * What a channel waits to send, in this process, such as pushes or emails: a few at a time, so a
 * slow service never holds an API answer nor floods the network. Bounded: once full, the oldest
 * waiting job is dropped and logged, as the in-app list still holds its notification. A job is
 * never retried.
 */
export class SendQueue {
  readonly #name: string;
  readonly #logger: Logger;
  readonly #concurrency: number;
  readonly #limit: number;
  readonly #waiting: SendJob[] = [];
  #running = 0;
  #idleWaiters: (() => void)[] = [];

  constructor(options: SendQueueOptions) {
    this.#name = options.name;
    this.#logger = options.logger;
    this.#concurrency = options.concurrency;
    this.#limit = options.limit;
  }

  /** Queues a job; it runs once a slot is free. A job that throws is logged. */
  add(job: SendJob): void {
    if (this.#waiting.length >= this.#limit) {
      this.#waiting.shift();
      this.#logger.warn(
        { queue: this.#name, limit: this.#limit },
        `The ${this.#name} queue is full; dropped its oldest ${this.#name}`,
      );
    }
    this.#waiting.push(job);
    this.#next();
  }

  /** How many jobs wait for a slot, not counting those running. */
  get waiting(): number {
    return this.#waiting.length;
  }

  /** Settles once no job waits or runs, such as before a server command's process exits. */
  idle(): Promise<void> {
    if (this.#running === 0 && this.#waiting.length === 0) return Promise.resolve();
    return new Promise((resolve) => {
      this.#idleWaiters.push(resolve);
    });
  }

  #next(): void {
    while (this.#running < this.#concurrency) {
      const job = this.#waiting.shift();
      if (job === undefined) break;
      this.#running += 1;
      void this.#run(job);
    }
    if (this.#running === 0 && this.#waiting.length === 0) {
      const waiters = this.#idleWaiters;
      this.#idleWaiters = [];
      for (const resolve of waiters) resolve();
    }
  }

  async #run(job: SendJob): Promise<void> {
    try {
      await job();
    } catch (error) {
      this.#logger.error({ err: error, queue: this.#name }, `A queued ${this.#name} failed`);
    } finally {
      this.#running -= 1;
      this.#next();
    }
  }
}
