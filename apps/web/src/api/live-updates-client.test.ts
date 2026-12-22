import type { LiveEvent, ServerMessage } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import {
  LiveUpdatesClient,
  liveUpdatesUrl,
  RECONNECT_DELAYS,
  type SocketLike,
  type SocketListeners,
} from "./live-updates-client.ts";

const STREAM = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const NEW_STREAM = "7a2d3b4c-5e6f-4a71-8b8c-0d1e2f3a4b5c";
const OCCURRED_AT = "2026-12-12T10:00:00.000Z";

/** A socket the test opens, answers and closes by hand. */
class FakeSocket implements SocketLike {
  readonly sent: unknown[] = [];
  closedByClient = false;
  readonly #listeners: SocketListeners;

  constructor(listeners: SocketListeners) {
    this.#listeners = listeners;
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.closedByClient = true;
  }

  open(): void {
    this.#listeners.onOpen();
  }

  receive(message: ServerMessage | string): void {
    this.#listeners.onMessage(typeof message === "string" ? message : JSON.stringify(message));
  }

  serverClose(code = 1006): void {
    this.#listeners.onClose(code);
  }
}

interface Scheduled {
  readonly callback: () => void;
  readonly delay: number;
  cancelled: boolean;
}

/** Builds a client on fake sockets and timers, with a randomness the test sets. */
function setUp() {
  const sockets: FakeSocket[] = [];
  const scheduled: Scheduled[] = [];
  const events: LiveEvent[] = [];
  const calls = { refetchAll: 0, sessionEnded: 0 };
  const randomness = { value: 0.5 };
  const client = new LiveUpdatesClient({
    url: "wss://home.example/api/v1/events",
    openSocket: (_url, listeners) => {
      const socket = new FakeSocket(listeners);
      sockets.push(socket);
      return socket;
    },
    timers: {
      setTimeout: (callback, delay) => scheduled.push({ callback, delay, cancelled: false }) - 1,
      clearTimeout: (handle) => {
        const timer = scheduled[handle];
        if (timer !== undefined) timer.cancelled = true;
      },
    },
    random: () => randomness.value,
    onEvent: (event) => events.push(event),
    onRefetchAll: () => {
      calls.refetchAll += 1;
    },
    onSessionEnded: () => {
      calls.sessionEnded += 1;
    },
  });

  function lastSocket(): FakeSocket {
    const socket = sockets.at(-1);
    if (socket === undefined) throw new Error("No socket opened.");
    return socket;
  }

  /** Runs the last timer the client set, as if its wait ended, and answers its delay. */
  function runReconnect(): number {
    const timer = scheduled.at(-1);
    if (timer === undefined || timer.cancelled) throw new Error("No reconnect is waiting.");
    timer.cancelled = true;
    timer.callback();
    return timer.delay;
  }

  return { client, sockets, scheduled, events, calls, randomness, lastSocket, runReconnect };
}

const subscribed = (
  sequence: number,
  catchUp: "none" | "replayed" | "refetch-all" = "none",
  streamId = STREAM,
): ServerMessage => ({
  type: "subscribed",
  streamId,
  sequence,
  events: ["module-switched"],
  catchUp,
});

const event = (sequence?: number): ServerMessage => ({
  type: "event",
  event: {
    type: "fixture-notes.note-added",
    occurredAt: OCCURRED_AT,
    noteId: "n1",
    ...(sequence === undefined ? {} : { sequence }),
  },
});

describe("liveUpdatesUrl", () => {
  it("opens wss: under https: and ws: under http:, on the page's host", () => {
    expect(liveUpdatesUrl({ protocol: "https:", host: "home.example" })).toBe(
      "wss://home.example/api/v1/events",
    );
    expect(liveUpdatesUrl({ protocol: "http:", host: "localhost:5173" })).toBe(
      "ws://localhost:5173/api/v1/events",
    );
  });
});

describe("LiveUpdatesClient", () => {
  it("subscribes on open, and again at once when the types change", () => {
    const { client, sockets, lastSocket } = setUp();
    client.subscribe(["module-switched"]);
    client.start();
    client.start();
    expect(sockets).toHaveLength(1);

    lastSocket().open();
    client.subscribe(["module-switched", "fixture-notes.note-added"]);

    expect(lastSocket().sent).toEqual([
      { type: "subscribe", events: ["module-switched"] },
      { type: "subscribe", events: ["module-switched", "fixture-notes.note-added"] },
    ]);
  });

  it("hands on events, and resumes after the last sequence it saw", () => {
    const { client, events, lastSocket, runReconnect } = setUp();
    client.subscribe(["fixture-notes.note-added"]);
    client.start();
    lastSocket().open();
    lastSocket().receive(subscribed(10, "none"));
    lastSocket().receive(event(11));
    lastSocket().receive(event(13));
    // An ephemeral event has no place in the stream.
    lastSocket().receive(event());
    // A replayed one arrives below the head and doesn't lower it.
    lastSocket().receive(event(12));
    expect(events.map((received) => received.sequence)).toEqual([11, 13, undefined, 12]);

    lastSocket().serverClose();
    runReconnect();
    lastSocket().open();

    expect(lastSocket().sent).toEqual([
      {
        type: "subscribe",
        events: ["fixture-notes.note-added"],
        resume: { streamId: STREAM, sequence: 13 },
      },
    ]);
  });

  it("resumes after the last replayed event it saw when the socket drops mid-replay", () => {
    const { client, lastSocket, runReconnect } = setUp();
    client.start();
    lastSocket().open();
    lastSocket().receive(subscribed(4));
    lastSocket().serverClose();
    runReconnect();
    lastSocket().open();
    // The head is 9, but only the replayed event 5 arrives before the socket drops.
    lastSocket().receive(subscribed(9, "replayed"));
    lastSocket().receive(event(5));
    lastSocket().serverClose();
    runReconnect();
    lastSocket().open();

    expect(lastSocket().sent).toEqual([
      { type: "subscribe", events: [], resume: { streamId: STREAM, sequence: 5 } },
    ]);
  });

  it("asks to refetch everything when the missed events can't be replayed", () => {
    const { client, calls, lastSocket, runReconnect } = setUp();
    client.start();
    lastSocket().open();
    lastSocket().receive(subscribed(3, "none"));
    expect(calls.refetchAll).toBe(0);

    lastSocket().serverClose();
    runReconnect();
    lastSocket().open();
    lastSocket().receive(subscribed(2, "refetch-all", NEW_STREAM));
    expect(calls.refetchAll).toBe(1);

    // From now on it resumes in the new stream, from its head.
    lastSocket().serverClose();
    runReconnect();
    lastSocket().open();
    expect(lastSocket().sent).toEqual([
      { type: "subscribe", events: [], resume: { streamId: NEW_STREAM, sequence: 2 } },
    ]);
  });

  it("backs off between failed reconnects, and starts over once subscribed", () => {
    const { client, lastSocket, runReconnect } = setUp();
    client.start();
    const delays: number[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      lastSocket().serverClose();
      delays.push(runReconnect());
    }
    expect(delays).toEqual([...RECONNECT_DELAYS, 10_000, 10_000]);

    lastSocket().open();
    lastSocket().receive(subscribed(0));
    lastSocket().serverClose();
    expect(runReconnect()).toBe(250);
  });

  it.each([
    [0, 0.8],
    [0.999_999, 1.2],
  ])("strays at most 20%% from each wait (random %d)", (random, factor) => {
    const { client, randomness, lastSocket, runReconnect } = setUp();
    randomness.value = random;
    client.start();
    for (const step of RECONNECT_DELAYS) {
      lastSocket().serverClose();
      const delay = runReconnect();
      expect(delay).toBeCloseTo(step * factor, -1);
      expect(delay).toBeGreaterThanOrEqual(Math.floor(step * 0.8));
      expect(delay).toBeLessThanOrEqual(Math.ceil(step * 1.2));
    }
  });

  it("stays closed when the session ended, until started again", () => {
    const { client, sockets, scheduled, calls, lastSocket } = setUp();
    client.start();
    lastSocket().open();
    lastSocket().serverClose(4401);

    expect(calls.sessionEnded).toBe(1);
    expect(scheduled).toHaveLength(0);
    expect(sockets).toHaveLength(1);

    client.start();
    expect(sockets).toHaveLength(2);
  });

  it("closes on stop and cancels a waiting reconnect", () => {
    const { client, sockets, scheduled, lastSocket } = setUp();
    client.start();
    lastSocket().serverClose();
    expect(scheduled).toHaveLength(1);

    client.stop();
    expect(scheduled[0]?.cancelled).toBe(true);

    client.start();
    const socket = lastSocket();
    client.stop();
    expect(socket.closedByClient).toBe(true);
    // A close the stopped socket reports afterwards reconnects nothing.
    socket.serverClose();
    expect(scheduled).toHaveLength(1);
    expect(sockets).toHaveLength(2);
  });

  it("skips messages it can't read", () => {
    const { client, events, calls, lastSocket } = setUp();
    client.start();
    lastSocket().open();

    expect(() => {
      lastSocket().receive("not json");
      lastSocket().receive(JSON.stringify({ type: "gossip" }));
      lastSocket().receive(JSON.stringify({ type: "event", event: { type: "Bad Type" } }));
      lastSocket().receive(JSON.stringify({ type: "subscribed", streamId: "not-a-uuid" }));
      lastSocket().receive({ type: "refused", reason: "Too many event types" });
    }).not.toThrow();
    expect(events).toEqual([]);
    expect(calls.refetchAll).toBe(0);

    lastSocket().receive(event(1));
    expect(events).toHaveLength(1);
  });
});
