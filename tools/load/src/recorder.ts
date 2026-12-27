import { maximum, median, p95 } from "./stats.ts";

/** How a subscriber caught up on (re)subscribing, as the server's `subscribed` message says. */
export type CatchUp = "none" | "replayed" | "refetch-all";

/** A write's event as both sides name it: its type and the item it is about. */
export function eventKey(type: string, itemId: string): string {
  return `${type}:${itemId}`;
}

export interface LoadReport {
  readonly durationSeconds: number;
  readonly writes: number;
  readonly writesPerSecond: number;
  readonly writeErrors: number;
  readonly writeMilliseconds: Percentiles;
  readonly eventsReceived: number;
  /** Gaps in a socket's sequence: events the socket should have had and didn't. */
  readonly eventsMissed: number;
  /** Events a reconnecting socket got through replay. */
  readonly eventsReplayed: number;
  readonly catchUps: Readonly<Record<CatchUp, number>>;
  readonly reconnects: number;
  /** From the start of a write to its event, on every socket that received it. */
  readonly writeToEventMilliseconds: Percentiles;
  readonly refetches: number;
  readonly refetchErrors: number;
  /** Write and refetch errors by {@link errorReason}, so a rate limit tells from a timeout. */
  readonly errorReasons: Readonly<Record<string, number>>;
}

/**
 * A short reason for a failed call: its HTTP status when the server answered, else the network
 * error's code (fetch wraps it as the cause), else its message.
 */
export function errorReason(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if ("status" in error && typeof error.status === "number") return `HTTP ${String(error.status)}`;
  const cause: unknown = error.cause;
  if (cause instanceof Error) {
    const code = "code" in cause && typeof cause.code === "string" ? cause.code : cause.message;
    return `${error.message}: ${code}`;
  }
  return error.message;
}

export interface Percentiles {
  readonly p50: number | null;
  readonly p95: number | null;
  readonly max: number | null;
}

export function percentiles(values: readonly number[]): Percentiles {
  return {
    p50: median(values) ?? null,
    p95: p95(values) ?? null,
    max: maximum(values) ?? null,
  };
}

/**
 * Counts what a load run did and saw. An event may reach a socket before the write's answer
 * reaches its writer, so a receipt waits for its write, and the other way round.
 */
export class Recorder {
  writes = 0;
  writeErrors = 0;
  eventsReceived = 0;
  eventsMissed = 0;
  eventsReplayed = 0;
  reconnects = 0;
  refetches = 0;
  refetchErrors = 0;
  readonly catchUps: Record<CatchUp, number> = { none: 0, replayed: 0, "refetch-all": 0 };
  readonly #errorReasons = new Map<string, number>();
  readonly #writeMilliseconds: number[] = [];
  readonly #writeToEventMilliseconds: number[] = [];
  readonly #writeStarts = new Map<string, number>();
  readonly #earlyReceipts = new Map<string, number[]>();

  /**
   * A write to an existing item is about to be sent. Its event can come before its answer, and the
   * key is the same as the item's earlier writes, so the start is set now: otherwise the event
   * would be timed from the item's previous write.
   */
  recordWriteStarted(key: string, startedAt: number): void {
    this.#writeStarts.set(key, startedAt);
  }

  /** A write answered: when it started, and the event it should cause. */
  recordWrite(key: string, startedAt: number, answeredAt: number): void {
    this.writes++;
    this.#writeMilliseconds.push(answeredAt - startedAt);
    this.#writeStarts.set(key, startedAt);
    const early = this.#earlyReceipts.get(key);
    if (early === undefined) return;
    this.#earlyReceipts.delete(key);
    for (const receivedAt of early) this.#writeToEventMilliseconds.push(receivedAt - startedAt);
  }

  recordWriteError(error: unknown): void {
    this.writeErrors++;
    this.#countReason(error);
  }

  recordRefetchError(error: unknown): void {
    this.refetchErrors++;
    this.#countReason(error);
  }

  #countReason(error: unknown): void {
    const reason = errorReason(error);
    this.#errorReasons.set(reason, (this.#errorReasons.get(reason) ?? 0) + 1);
  }

  /** A socket received a live event of the load's own writes. */
  recordEvent(key: string, receivedAt: number): void {
    this.eventsReceived++;
    const startedAt = this.#writeStarts.get(key);
    if (startedAt !== undefined) {
      this.#writeToEventMilliseconds.push(receivedAt - startedAt);
      return;
    }
    const early = this.#earlyReceipts.get(key);
    if (early === undefined) this.#earlyReceipts.set(key, [receivedAt]);
    else early.push(receivedAt);
  }

  report(durationSeconds: number): LoadReport {
    return {
      durationSeconds,
      writes: this.writes,
      writesPerSecond: durationSeconds > 0 ? this.writes / durationSeconds : 0,
      writeErrors: this.writeErrors,
      writeMilliseconds: percentiles(this.#writeMilliseconds),
      eventsReceived: this.eventsReceived,
      eventsMissed: this.eventsMissed,
      eventsReplayed: this.eventsReplayed,
      catchUps: { ...this.catchUps },
      reconnects: this.reconnects,
      writeToEventMilliseconds: percentiles(this.#writeToEventMilliseconds),
      refetches: this.refetches,
      refetchErrors: this.refetchErrors,
      errorReasons: Object.fromEntries(this.#errorReasons),
    };
  }
}
