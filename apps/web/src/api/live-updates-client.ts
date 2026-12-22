import {
  EVENTS_PATH,
  serverMessageSchema,
  SESSION_ENDED_CLOSE_CODE,
  type ClientMessage,
  type LiveEvent,
} from "@nothomealone/contracts";

/** What the client hears from its socket. */
export interface SocketListeners {
  readonly onOpen: () => void;
  readonly onMessage: (data: unknown) => void;
  readonly onClose: (code: number) => void;
}

/**
 * What the client uses of an open socket, so tests can hand it a fake. A socket that fails to
 * connect closes too, so the client needs no error listener.
 */
export interface SocketLike {
  send(data: string): void;
  close(): void;
}

/** Opens a socket at `url` that reports to `listeners`. */
export type OpenSocket = (url: string, listeners: SocketListeners) => SocketLike;

/** The timers the client waits with before reconnecting; tests give fakes. */
export interface Timers {
  readonly setTimeout: (callback: () => void, delay: number) => number;
  readonly clearTimeout: (handle: number) => void;
}

/** What the client tells its owner. */
export interface LiveUpdatesCallbacks {
  /** An event arrived, replayed or live. */
  readonly onEvent: (event: LiveEvent) => void;
  /** The events missed while away can't be replayed, so everything shown may be out of date. */
  readonly onRefetchAll: () => void;
  /** The server closed the socket because the session ended; the client stays closed. */
  readonly onSessionEnded: () => void;
  /**
   * The socket is subscribed again after opening, so the server is reachable: the moment to send
   * what waited for it, as the shopping list's outbox.
   */
  readonly onConnected?: (() => void) | undefined;
}

export interface LiveUpdatesClientOptions extends LiveUpdatesCallbacks {
  /** The socket's address, from `liveUpdatesUrl`. */
  readonly url: string;
  readonly openSocket: OpenSocket;
  readonly timers: Timers;
  /** A number in [0, 1), such as `Math.random`, which spreads the reconnects of many clients. */
  readonly random: () => number;
}

/** What the provider drives of a client: the class below, or a test's fake. */
export interface LiveUpdatesConnection {
  start(): void;
  stop(): void;
  subscribe(events: readonly string[]): void;
}

/** Makes a client that reports to the given callbacks. */
export type LiveUpdatesClientFactory = (callbacks: LiveUpdatesCallbacks) => LiveUpdatesConnection;

/** The waits before each reconnect in a row, in milliseconds; the last one repeats. */
export const RECONNECT_DELAYS = [250, 500, 1000, 2000, 4000, 10_000] as const;

/** How far a wait may stray from its step either way, so clients don't reconnect together. */
export const RECONNECT_JITTER = 0.2;

/** The live-updates socket's address on the page's own server: `wss:` under `https:`. */
export function liveUpdatesUrl(location: Pick<Location, "protocol" | "host">): string {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}${EVENTS_PATH}`;
}

/**
 * One live-updates socket (docs/live-updates/spec.md, Transport and events). It subscribes on
 * every open, reconnects with backoff, and resumes where it stopped so the server replays what it
 * missed. Where it stopped is kept in memory only: a reloaded page fetches everything anyway.
 */
export class LiveUpdatesClient implements LiveUpdatesConnection {
  readonly #options: LiveUpdatesClientOptions;
  #events: readonly string[] = [];
  /** Between `start()` and `stop()`, or until the session ended. */
  #running = false;
  #socket: SocketLike | undefined;
  #open = false;
  #reconnectTimer: number | undefined;
  /** The backoff step of the next reconnect; back to the first once a subscription succeeds. */
  #failedAttempts = 0;
  #streamId: string | undefined;
  #lastSequence = 0;

  constructor(options: LiveUpdatesClientOptions) {
    this.#options = options;
  }

  /** Opens the socket, unless it is open or opening already. */
  start(): void {
    if (this.#running) return;
    this.#running = true;
    this.#connect();
  }

  /** Closes the socket and cancels any reconnect. */
  stop(): void {
    this.#running = false;
    this.#cancelReconnect();
    const socket = this.#socket;
    this.#forgetSocket();
    // Whatever it still reports is ignored: it is no longer the current socket.
    socket?.close();
  }

  /** Sets the event types to receive, replacing the earlier ones; sent at once while open. */
  subscribe(events: readonly string[]): void {
    this.#events = [...events];
    if (this.#open) this.#sendSubscribe();
  }

  #connect(): void {
    // A socket stopped or replaced may still report; only the current one counts.
    const socket: SocketLike = this.#options.openSocket(this.#options.url, {
      onOpen: () => {
        if (this.#socket !== socket) return;
        this.#open = true;
        this.#sendSubscribe();
      },
      onMessage: (data) => {
        if (this.#socket === socket) this.#receive(data);
      },
      onClose: (code) => {
        if (this.#socket === socket) this.#closed(code);
      },
    });
    this.#socket = socket;
  }

  #sendSubscribe(): void {
    const message: ClientMessage =
      this.#streamId === undefined
        ? { type: "subscribe", events: [...this.#events] }
        : {
            type: "subscribe",
            events: [...this.#events],
            resume: { streamId: this.#streamId, sequence: this.#lastSequence },
          };
    this.#socket?.send(JSON.stringify(message));
  }

  #receive(data: unknown): void {
    if (typeof data !== "string") return;
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    // A message this client doesn't understand, such as one from a newer server, is skipped.
    const parsed = serverMessageSchema.safeParse(json);
    if (!parsed.success) return;
    const message = parsed.data;
    switch (message.type) {
      case "subscribed": {
        // A replay follows this answer, so the stream resumes where it did until each replayed
        // event moves it on: a socket lost mid-replay then resumes with the events it missed.
        // Otherwise there is nothing to replay, and it resumes from the stream's head now, which
        // starts a new stream's count afresh.
        this.#streamId = message.streamId;
        if (message.catchUp !== "replayed") this.#lastSequence = message.sequence;
        this.#failedAttempts = 0;
        if (message.catchUp === "refetch-all") this.#options.onRefetchAll();
        this.#options.onConnected?.();
        return;
      }
      case "event": {
        const { sequence } = message.event;
        // Ephemeral events have no place in the stream, so they don't move where it resumes.
        if (sequence !== undefined) this.#lastSequence = Math.max(this.#lastSequence, sequence);
        this.#options.onEvent(message.event);
        return;
      }
      case "refused": {
        // The server refuses only a subscription this client never sends, such as too many types.
        return;
      }
    }
  }

  #closed(code: number): void {
    this.#forgetSocket();
    if (!this.#running) return;
    if (code === SESSION_ENDED_CLOSE_CODE) {
      // Reconnecting would only be refused; the member signs in again, and the owner starts it.
      this.#running = false;
      this.#options.onSessionEnded();
      return;
    }
    this.#scheduleReconnect();
  }

  #scheduleReconnect(): void {
    const step =
      RECONNECT_DELAYS[Math.min(this.#failedAttempts, RECONNECT_DELAYS.length - 1)] ??
      RECONNECT_DELAYS[0];
    this.#failedAttempts += 1;
    const jitter = (this.#options.random() * 2 - 1) * RECONNECT_JITTER;
    this.#reconnectTimer = this.#options.timers.setTimeout(
      () => {
        this.#reconnectTimer = undefined;
        if (this.#running) this.#connect();
      },
      Math.round(step * (1 + jitter)),
    );
  }

  #cancelReconnect(): void {
    if (this.#reconnectTimer === undefined) return;
    this.#options.timers.clearTimeout(this.#reconnectTimer);
    this.#reconnectTimer = undefined;
  }

  #forgetSocket(): void {
    this.#socket = undefined;
    this.#open = false;
  }
}

/** A client on the page's own server, with the browser's WebSocket, timers and randomness. */
export const createBrowserLiveUpdatesClient: LiveUpdatesClientFactory = (callbacks) =>
  new LiveUpdatesClient({
    ...callbacks,
    url: liveUpdatesUrl(window.location),
    openSocket: (url, listeners) => {
      const socket = new WebSocket(url);
      socket.addEventListener("open", () => {
        listeners.onOpen();
      });
      socket.addEventListener("message", (message) => {
        listeners.onMessage(message.data);
      });
      socket.addEventListener("close", (close) => {
        listeners.onClose(close.code);
      });
      return socket;
    },
    timers: {
      setTimeout: (callback, delay) => window.setTimeout(callback, delay),
      clearTimeout: (handle) => {
        window.clearTimeout(handle);
      },
    },
    random: Math.random,
  });
