import type { Logger } from "../../logger.ts";

export const PUSH_QUEUE_CONCURRENCY = 4;
export const PUSH_QUEUE_LIMIT = 1000;

export type PushJob = () => Promise<void>;

export interface PushQueueOptions {
  readonly logger: Logger;
  readonly concurrency?: number;
  readonly limit?: number;
}

/**
 * The pushes waiting to be sent, in this process: a few at a time, so a slow push service never
 * holds an API answer nor floods the network. Bounded: once full, the oldest waiting push is
 * dropped and logged, as the in-app list still holds its notification.
 */
export class PushQueue {
  readonly #logger: Logger;
  readonly #concurrency: number;
  readonly #limit: number;
  readonly #waiting: PushJob[] = [];
  #running = 0;
  #idleWaiters: (() => void)[] = [];

  constructor(options: PushQueueOptions) {
    this.#logger = options.logger;
    this.#concurrency = options.concurrency ?? PUSH_QUEUE_CONCURRENCY;
    this.#limit = options.limit ?? PUSH_QUEUE_LIMIT;
  }

  /** Queues a job; it runs once a slot is free. A job that throws is logged. */
  add(job: PushJob): void {
    if (this.#waiting.length >= this.#limit) {
      this.#waiting.shift();
      this.#logger.warn({ limit: this.#limit }, "The push queue is full; dropped its oldest push");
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

  async #run(job: PushJob): Promise<void> {
    try {
      await job();
    } catch (error) {
      this.#logger.error({ err: error }, "A push failed");
    } finally {
      this.#running -= 1;
      this.#next();
    }
  }
}
