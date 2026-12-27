// A live-updates socket, as a screen of the web app or an app such as Home Assistant keeps it:
// opened as the session's caller, subscribed to some types of events, and on a drop reopened with
// where it stopped, to have the missed events replayed
// (docs/live-updates/decisions/0001-websocket-with-replay.md).
import {
  EVENTS_PATH,
  serverMessageSchema,
  shoppingListEvents,
  type ClientMessage,
  type LiveEvent,
  type ServerMessage,
} from "@nothomealone/contracts";
import { WebSocket } from "ws";
import { z } from "zod";
import type { ApiSession } from "./api.ts";
import { eventKey, type Recorder } from "./recorder.ts";

export const SHOPPING_LIST_EVENT_TYPES = shoppingListEvents.map((event) => event.type);

const RECONNECT_AFTER_MS = 1000;

/** The ids every shopping-list event carries, the list's and, for an item's event, the item's. */
const shoppingListIdsSchema = z.object({ listId: z.string(), itemId: z.string().optional() });

export type ShoppingListIds = z.infer<typeof shoppingListIdsSchema>;

/** The ids in a shopping-list event; undefined for any other event. */
export function shoppingListIdsIn(event: LiveEvent): ShoppingListIds | undefined {
  return shoppingListIdsSchema.safeParse(event).data;
}

export interface LiveSocketOptions {
  readonly session: ApiSession;
  readonly recorder: Recorder;
  readonly eventTypes: readonly string[];
  /** Called on every event, as a screen refetches what it names. */
  readonly onEvent: (event: LiveEvent) => void;
}

function parseServerMessage(data: WebSocket.RawData): ServerMessage | undefined {
  const text = Array.isArray(data)
    ? Buffer.concat(data).toString("utf8")
    : data instanceof ArrayBuffer
      ? Buffer.from(data).toString("utf8")
      : data.toString("utf8");
  const json: unknown = JSON.parse(text);
  const parsed = serverMessageSchema.safeParse(json);
  return parsed.success ? parsed.data : undefined;
}

export class LiveSocket {
  readonly #options: LiveSocketOptions;
  #socket: WebSocket | undefined;
  #closing = false;
  #streamId: string | undefined;
  #lastSequence: number | undefined;
  /** Events up to this sequence come as replay after a resume. */
  #replayUntil = 0;

  constructor(options: LiveSocketOptions) {
    this.#options = options;
  }

  /** Opens the socket and resolves once the server confirmed the subscription. */
  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const { session } = this.#options;
      const url = new URL(EVENTS_PATH, session.baseUrl);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url, {
        headers: session.callerHeaders,
      });
      this.#socket = socket;
      let subscribed = false;

      socket.on("open", () => {
        const subscribe: ClientMessage = {
          type: "subscribe",
          events: [...this.#options.eventTypes],
          ...(this.#streamId === undefined || this.#lastSequence === undefined
            ? {}
            : { resume: { streamId: this.#streamId, sequence: this.#lastSequence } }),
        };
        socket.send(JSON.stringify(subscribe));
      });
      socket.on("message", (data: WebSocket.RawData) => {
        const message = parseServerMessage(data);
        if (message?.type === "subscribed" && !subscribed) {
          subscribed = true;
          this.#onSubscribed(message);
          resolve();
        } else if (message?.type === "event") {
          this.#onEvent(message.event);
        } else if (message?.type === "refused") {
          reject(new Error(`The socket's subscription was refused: ${message.reason}`));
        }
      });
      socket.on("error", (error: Error) => {
        if (!subscribed) reject(error);
      });
      socket.on("close", () => {
        if (!subscribed) reject(new Error("The socket closed before it subscribed"));
        else if (!this.#closing) this.#reconnect();
      });
    });
  }

  close(): void {
    this.#closing = true;
    this.#socket?.close(1000);
  }

  /** Loses the connection, as a network does; the socket opens again and catches up by itself. */
  drop(): void {
    this.#socket?.terminate();
  }

  #onSubscribed(message: Extract<ServerMessage, { type: "subscribed" }>): void {
    const { recorder } = this.#options;
    recorder.catchUps[message.catchUp]++;
    if (message.catchUp === "replayed") {
      this.#replayUntil = message.sequence;
    } else {
      this.#streamId = message.streamId;
      this.#lastSequence = message.sequence;
    }
  }

  #onEvent(event: LiveEvent): void {
    const { recorder } = this.#options;
    const { sequence } = event;
    if (sequence !== undefined) {
      // All of the load's members may see every list, so a gap is an event this socket missed.
      if (this.#lastSequence !== undefined && sequence > this.#lastSequence + 1) {
        recorder.eventsMissed += sequence - this.#lastSequence - 1;
      }
      if (sequence <= this.#replayUntil) recorder.eventsReplayed++;
      this.#lastSequence = Math.max(this.#lastSequence ?? 0, sequence);
    }
    const itemId = shoppingListIdsIn(event)?.itemId;
    if (itemId !== undefined) recorder.recordEvent(eventKey(event.type, itemId), performance.now());
    this.#options.onEvent(event);
  }

  #reconnect(): void {
    this.#options.recorder.reconnects++;
    setTimeout(() => {
      if (this.#closing) return;
      this.open().catch(() => {
        if (!this.#closing) this.#reconnect();
      });
    }, RECONNECT_AFTER_MS);
  }
}
