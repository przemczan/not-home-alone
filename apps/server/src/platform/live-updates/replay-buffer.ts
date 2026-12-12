import type { LiveEvent } from "@nothomealone/contracts";
import type { Clock } from "../clock.ts";
import type { Delivery } from "./audience-filter.ts";

/** How long, and how many, events stay for replay (docs/live-updates/decisions/0009-replay-buffer-size.md). */
export const REPLAY_WINDOW_MS = 30 * 60 * 1000;
export const REPLAY_MAX_EVENTS = 5000;

/** An event kept for replay, with whom it may reach, filtered again at replay time. */
export type BufferedEvent = Delivery & {
  readonly event: LiveEvent & { readonly sequence: number };
  /** When it was appended, by the buffer's clock. */
  readonly at: number;
};

/** What a resuming client is owed: the events after its sequence, or everything refetched. */
export type Replay =
  | { readonly kind: "replay"; readonly events: readonly BufferedEvent[] }
  | { readonly kind: "refetch-all" };

export interface ReplayBufferOptions {
  readonly clock: Clock;
  readonly windowMs?: number;
  readonly maxEvents?: number;
}

/**
 * The last events of the stream, in sequence order, for clients that reconnect. It lives in memory
 * only, so a restart empties it along with the stream. Ephemeral events never enter it: they have
 * no sequence (docs/live-updates/decisions/0002-live-changes-per-module.md).
 */
export class ReplayBuffer {
  readonly #clock: Clock;
  readonly #windowMs: number;
  readonly #maxEvents: number;
  readonly #events: BufferedEvent[] = [];
  /** The highest sequence pruned; a client that saw less has missed events no longer here. */
  #droppedThrough = 0;
  /** The last sequence appended. */
  #head = 0;

  constructor(options: ReplayBufferOptions) {
    this.#clock = options.clock;
    this.#windowMs = options.windowMs ?? REPLAY_WINDOW_MS;
    this.#maxEvents = options.maxEvents ?? REPLAY_MAX_EVENTS;
  }

  get droppedThrough(): number {
    return this.#droppedThrough;
  }

  get size(): number {
    return this.#events.length;
  }

  /** Appends the stream's next event; its sequence must follow the last one appended. */
  append(event: BufferedEvent["event"], delivery: Delivery): void {
    if (event.sequence <= this.#head) {
      throw new Error(`Sequence ${String(event.sequence)} does not follow ${String(this.#head)}`);
    }
    this.#events.push({ ...delivery, event, at: this.#clock.now().getTime() });
    this.#head = event.sequence;
    this.#prune();
  }

  /** The buffered events after `sequence`, or `refetch-all` when some of them are gone. */
  since(sequence: number): Replay {
    this.#prune();
    // Ahead of the head is a sequence this stream never sent: the client's state can't be trusted.
    if (sequence < this.#droppedThrough || sequence > this.#head) return { kind: "refetch-all" };
    return {
      kind: "replay",
      events: this.#events.filter((each) => each.event.sequence > sequence),
    };
  }

  #prune(): void {
    const oldest = this.#clock.now().getTime() - this.#windowMs;
    const firstInWindow = this.#events.findIndex((each) => each.at >= oldest);
    const drop = Math.max(
      this.#events.length - this.#maxEvents,
      firstInWindow === -1 ? this.#events.length : firstInWindow,
    );
    const dropped = this.#events.splice(0, drop).at(-1);
    if (dropped !== undefined) this.#droppedThrough = dropped.event.sequence;
  }
}
