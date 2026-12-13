import type {
  PushDelivery,
  PushResult,
  PushSender,
  PushTarget,
} from "../platform/notifications/index.ts";

/** A push the fake was asked to send, its payload parsed. */
export interface SentPush {
  readonly endpoint: string;
  readonly payload: unknown;
  readonly delivery: PushDelivery;
}

/**
 * A {@link PushSender} that reaches no push service: it records each push, and answers `sent`
 * unless a test sets another answer for an endpoint.
 */
export class FakePushSender implements PushSender {
  readonly sent: SentPush[] = [];
  readonly #answers = new Map<string, PushResult | Error>();
  #waiters: { count: number; resolve: () => void }[] = [];

  /** Answers every later push to `endpoint` with `result`, or rejects with an error. */
  answer(endpoint: string, result: PushResult | Error): void {
    this.#answers.set(endpoint, result);
  }

  send(target: PushTarget, payload: string, delivery: PushDelivery): Promise<PushResult> {
    this.sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload), delivery });
    this.#settleWaiters();
    const answer = this.#answers.get(target.endpoint) ?? { outcome: "sent" };
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  }

  /** Settles once `count` pushes in all were sent, as pushes go out after the API answers. */
  sentCount(count: number): Promise<void> {
    if (this.sent.length >= count) return Promise.resolve();
    return new Promise((resolve) => {
      this.#waiters.push({ count, resolve });
    });
  }

  #settleWaiters(): void {
    const ready = this.#waiters.filter((waiter) => this.sent.length >= waiter.count);
    this.#waiters = this.#waiters.filter((waiter) => this.sent.length < waiter.count);
    for (const waiter of ready) waiter.resolve();
  }
}
