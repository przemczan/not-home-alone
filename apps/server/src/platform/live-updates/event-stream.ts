import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import {
  clientMessageSchema,
  EVENTS_PATH,
  platformLiveEvents,
  problemMediaType,
  SESSION_ENDED_CLOSE_CODE,
  type CatchUp,
  type ClientMessage,
  type LiveEvent,
  type LiveEventDefinition,
  type LiveEventPayload,
  type ServerMessage,
} from "@nothomealone/contracts";
import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import type { Clock } from "../clock.ts";
import type { DomainEventBus } from "../events/domain-event-bus.ts";
import { apiVersionRetiredBody, type ApiVersionLifecycle } from "../http/api-version-lifecycle.ts";
import { MemberPermissionChanged } from "../modules/member-permission-changed.ts";
import { ModuleSwitched } from "../modules/module-switched.ts";
import type {
  Caller,
  CallerResolver,
  ConnectionCaller,
  SessionCredential,
  SessionEndedHook,
} from "../http/caller.ts";
import { isSameOrigin } from "../http/request-origin.ts";
import { SESSION_COOKIE } from "../http/session-cookie.ts";
import { sessionCredentialOf, sessionTransportOf } from "../http/session-credential.ts";
import {
  mayReach,
  mayReachConnection,
  type ConnectionModuleAccess,
  type Delivery,
  type ModuleAccess,
  type PlatformAudience,
} from "./audience-filter.ts";
import type { LiveEventFields, LiveEvents, PublishOptions } from "./live-events.ts";
import { ReplayBuffer } from "./replay-buffer.ts";

const GOING_AWAY = 1001;
/** Inbound messages are subscriptions only; anything bigger is not one. */
const MAX_PAYLOAD_BYTES = 16 * 1024;

export const HEARTBEAT_EVERY_MS = 30 * 1000;
/** How often open sockets' sessions are checked for having ended without the hook telling. */
export const SESSION_CHECK_EVERY_MS = 60 * 1000;

type PlatformLiveEventPayload = LiveEventPayload<(typeof platformLiveEvents)[number]>;

/** An event type the stream sends: a module's, or the platform's with no module. */
interface RoutedEventType {
  readonly moduleKey: string | null;
  readonly definition: LiveEventDefinition;
}

/** A module's declared event type, as the stream checks and routes it. */
export interface DeclaredEventType extends RoutedEventType {
  readonly moduleKey: string;
}

/** How often sockets are pinged and their sessions checked; shorter in tests. */
export interface LiveUpdatesTiming {
  readonly heartbeatEveryMs?: number;
  readonly sessionCheckEveryMs?: number;
}

export interface EventStreamDependencies extends LiveUpdatesTiming {
  /** The instance's family, whose sessions open sockets. */
  readonly familyId: string;
  /** Where members reach the instance, which a browser's `Origin` must match. */
  readonly origin: string;
  readonly callers: CallerResolver;
  readonly sessionEnded: SessionEndedHook;
  readonly modules: ModuleAccess & ConnectionModuleAccess;
  /** Every module's event types. */
  readonly eventTypes: readonly DeclaredEventType[];
  readonly clock: Clock;
  /** Refuses the upgrade when its API version is retired, and marks it when deprecated. */
  readonly apiVersionLifecycle: ApiVersionLifecycle;
  readonly log: FastifyBaseLogger;
}

/** Whom a socket belongs to: a signed-in member, or an integration session. */
type SocketHolder = Caller | ConnectionCaller;

/** An open socket's holder, session and subscription. */
interface OpenSocket {
  holder: SocketHolder;
  readonly credential: SessionCredential;
  events: ReadonlySet<string>;
  /** Whether it answered the last ping. */
  alive: boolean;
}

/**
 * The live-updates WebSocket at EVENTS_PATH (docs/live-updates/spec.md): one per open screen,
 * opened with the session cookie from the instance's own pages, or by the native app with its
 * bearer header (docs/architecture/decisions/0007-mobile-app-authentication.md), or by an
 * integration session with its token (docs/integrations/home-assistant.md). A client
 * subscribes to event types and gets each event of those types it may see, numbered by one
 * sequence for the whole server, in
 * a stream that starts anew with every process. A client that reconnects gets the events it missed
 * from the replay buffer, or is told to refetch everything. Every event passes the audience filter,
 * at sending and at replay, against the modules' state now.
 */
export class EventStream implements LiveEvents {
  readonly streamId = randomUUID();
  readonly #dependencies: EventStreamDependencies;
  readonly #server = new WebSocketServer({
    noServer: true,
    // Compression costs memory per socket, which a Raspberry Pi can't spare; events are small.
    perMessageDeflate: false,
    maxPayload: MAX_PAYLOAD_BYTES,
  });
  readonly #sockets = new Map<WebSocket, OpenSocket>();
  readonly #buffer: ReplayBuffer;
  readonly #eventTypes: ReadonlyMap<string, RoutedEventType>;
  readonly #timers: NodeJS.Timeout[] = [];
  readonly #stopListening: () => void;
  #sequence = 0;

  constructor(dependencies: EventStreamDependencies) {
    this.#dependencies = dependencies;
    this.#buffer = new ReplayBuffer({ clock: dependencies.clock });
    const eventTypes: readonly RoutedEventType[] = [
      ...platformLiveEvents.map((definition) => ({ moduleKey: null, definition })),
      ...dependencies.eventTypes,
    ];
    this.#eventTypes = new Map(eventTypes.map((each) => [each.definition.type, each]));
    this.#server.on("headers", (headers, request) => {
      headers.push(...headerLines(dependencies.apiVersionLifecycle.headersFor(request.url ?? "")));
    });
    this.#stopListening = dependencies.sessionEnded.onSessionEnded((sessionId) => {
      this.#closeSessions((holder) => sessionIdOf(holder) === sessionId);
    });
    this.#timers.push(
      setInterval(() => {
        this.#heartbeat();
      }, dependencies.heartbeatEveryMs ?? HEARTBEAT_EVERY_MS),
      setInterval(() => {
        // A throw in a timer would end the process; the next check tries again.
        try {
          this.#checkSessions();
        } catch (error) {
          dependencies.log.error({ err: error }, "Live-updates sockets' sessions weren't checked");
        }
      }, dependencies.sessionCheckEveryMs ?? SESSION_CHECK_EVERY_MS),
    );
  }

  /** The sockets open now, from every member and integration session. */
  openConnections(): number {
    return this.#sockets.size;
  }

  /**
   * Answers an HTTP upgrade: refuses another path with 404, a request from another site with 403
   * and one without a session with 401, before any socket opens. The session comes from the cookie
   * alone; a token in the query string is never read.
   */
  readonly upgrade = (
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    cookies: Readonly<Record<string, string | undefined>>,
  ): void => {
    // Node takes its own error listener off an upgrading socket, and nothing catches a throw in an
    // `upgrade` listener: either would end the process, so neither may escape.
    const onSocketError = (error: Error): void => {
      this.#dependencies.log.debug({ err: error }, "A live-updates upgrade's socket failed");
    };
    socket.on("error", onSocketError);
    const lifecycle = this.#dependencies.apiVersionLifecycle;
    const versionHeaders = headerLines(lifecycle.headersFor(request.url ?? ""));
    try {
      const retired = lifecycle.retiredVersionOf(request.url ?? "");
      if (retired !== undefined) {
        refuseUpgrade(socket, "410 Gone", versionHeaders, {
          mediaType: problemMediaType,
          text: apiVersionRetiredBody(retired),
        });
        return;
      }
      const admitted = this.#admit(request, cookies);
      if (typeof admitted === "string") {
        refuseUpgrade(socket, admitted, versionHeaders);
        return;
      }
      // ws listens for the socket's errors from here on.
      socket.off("error", onSocketError);
      this.#server.handleUpgrade(request, socket, head, (client) => {
        this.#connect(client, admitted.holder, admitted.credential);
      });
    } catch (error) {
      this.#dependencies.log.error({ err: error }, "A live-updates upgrade failed");
      refuseUpgrade(socket, "500 Internal Server Error", versionHeaders);
    }
  };

  /** The upgrade's member or integration session, or the status it is refused with. */
  #admit(
    request: IncomingMessage,
    cookies: Readonly<Record<string, string | undefined>>,
  ): { readonly holder: SocketHolder; readonly credential: SessionCredential } | string {
    const url = URL.parse(request.url ?? "", "http://localhost");
    if (url === null) return "400 Bad Request";
    if (url.pathname !== EVENTS_PATH) return "404 Not Found";
    const credential = sessionCredentialOf(request.headers, cookies[SESSION_COOKIE]);
    // Checked before the session, so a page of another site can't make the server touch one. The
    // native app's bearer header is no browser's ambient credential, so it needs no Origin.
    const fromApp = sessionTransportOf(request.headers) === "bearer";
    if (!fromApp && !isSameOrigin(request.headers, this.#dependencies.origin)) {
      return "403 Forbidden";
    }
    if (credential === undefined) return "401 Unauthorized";
    const holder = this.#resolve(credential);
    if (holder === null) return "401 Unauthorized";
    // Like every signed-in route, until a one-time password is replaced.
    if (!isConnection(holder) && holder.passwordChangeRequired) return "403 Forbidden";
    return { holder, credential };
  }

  #resolve(credential: SessionCredential): SocketHolder | null {
    const { callers, familyId } = this.#dependencies;
    return callers.resolve(familyId, credential) ?? callers.resolveConnection(familyId, credential);
  }

  publish(event: LiveEventFields, options: PublishOptions): void {
    const declared = this.#eventTypes.get(event.type);
    if (declared === undefined || declared.moduleKey === null) {
      throw new Error(`No module declares the live event type ${event.type}`);
    }
    this.#send(
      event,
      declared,
      { moduleKey: declared.moduleKey, audience: options.audience },
      options.ephemeral === true,
    );
  }

  /** Sends a platform event, such as `module-switched`, which no module's switch or permission gates. */
  publishPlatform(event: PlatformLiveEventPayload, audience: PlatformAudience): void {
    const declared = this.#eventTypes.get(event.type);
    if (declared === undefined || declared.moduleKey !== null) {
      throw new Error(`${event.type} is not a platform live event type`);
    }
    this.#send(event, declared, { moduleKey: null, audience }, false);
  }

  /** Stops the timers and closes every socket, before the HTTP server closes. */
  close(): void {
    for (const timer of this.#timers) clearInterval(timer);
    this.#stopListening();
    for (const client of this.#sockets.keys()) client.close(GOING_AWAY);
    this.#server.close();
  }

  #send(
    fields: LiveEventFields,
    declared: RoutedEventType,
    delivery: Delivery,
    ephemeral: boolean,
  ): void {
    const sequence = ephemeral ? undefined : this.#sequence + 1;
    // Parsed against the declared schema, so an event carries only the fields it declares.
    const event: LiveEvent = declared.definition.schema.parse({
      ...fields,
      occurredAt: this.#dependencies.clock.now().toISOString(),
      ...(sequence === undefined ? {} : { sequence }),
    });
    if (sequence !== undefined) {
      this.#sequence = sequence;
      this.#buffer.append({ ...event, sequence }, delivery);
    }
    const message = JSON.stringify({ type: "event", event } satisfies ServerMessage);
    for (const [client, openSocket] of this.#sockets) {
      if (this.#receives(openSocket, event.type, delivery)) sendRaw(client, message);
    }
  }

  #receives({ events, holder }: OpenSocket, type: string, delivery: Delivery): boolean {
    if (!events.has(type)) return false;
    const { modules, clock } = this.#dependencies;
    return isConnection(holder)
      ? mayReachConnection(delivery, holder, modules, clock.now())
      : mayReach(delivery, holder, modules);
  }

  #connect(client: WebSocket, holder: SocketHolder, credential: SessionCredential): void {
    this.#sockets.set(client, { holder, credential, events: new Set(), alive: true });
    client.on("message", (data, isBinary) => {
      this.#receive(client, data, isBinary);
    });
    client.on("pong", () => {
      const openSocket = this.#sockets.get(client);
      if (openSocket !== undefined) openSocket.alive = true;
    });
    client.on("close", () => this.#sockets.delete(client));
    client.on("error", (error) => {
      this.#dependencies.log.warn({ err: error }, "A live-updates socket failed");
    });
  }

  #receive(client: WebSocket, data: RawData, isBinary: boolean): void {
    const openSocket = this.#sockets.get(client);
    if (openSocket === undefined) return;
    // A text frame comes as one Buffer, as the server leaves `binaryType` at its default.
    const message =
      isBinary || !Buffer.isBuffer(data) ? undefined : parseClientMessage(data.toString("utf8"));
    if (message === undefined) {
      send(client, { type: "refused", reason: "Not a subscribe message." });
      return;
    }
    this.#subscribe(client, openSocket, message);
  }

  /**
   * Replaces the socket's subscription and catches it up, all in one synchronous run, so no event
   * is published between the answer and the replay.
   */
  #subscribe(client: WebSocket, openSocket: OpenSocket, message: ClientMessage): void {
    // An unknown type is left out rather than refused: the answer lists what the socket gets.
    openSocket.events = new Set(message.events.filter((type) => this.#eventTypes.has(type)));
    const replay =
      message.resume === undefined
        ? undefined
        : message.resume.streamId === this.streamId
          ? this.#buffer.since(message.resume.sequence)
          : ({ kind: "refetch-all" } as const);
    const catchUp: CatchUp =
      replay === undefined ? "none" : replay.kind === "replay" ? "replayed" : "refetch-all";
    send(client, {
      type: "subscribed",
      streamId: this.streamId,
      sequence: this.#sequence,
      events: [...openSocket.events].toSorted(),
      catchUp,
    });
    if (replay?.kind !== "replay") return;
    for (const buffered of replay.events) {
      if (this.#receives(openSocket, buffered.event.type, buffered)) {
        send(client, { type: "event", event: buffered.event });
      }
    }
  }

  /** Terminates each socket that didn't answer the last ping, and pings the others. */
  #heartbeat(): void {
    for (const [client, openSocket] of this.#sockets) {
      if (!openSocket.alive) {
        client.terminate();
        continue;
      }
      openSocket.alive = false;
      client.ping();
    }
  }

  /**
   * The hook tells only of sessions ended through this process's own calls; a session also ends by
   * expiring, with nobody asking. So every minute each open socket's session is looked up again,
   * which also refreshes the member's role for the filter.
   */
  #checkSessions(): void {
    const byToken = new Map<string, SocketHolder | null>();
    for (const openSocket of this.#sockets.values()) {
      const { token } = openSocket.credential;
      if (!byToken.has(token)) {
        byToken.set(token, this.#resolve(openSocket.credential));
      }
      const holder = byToken.get(token);
      if (holder !== undefined && holder !== null) openSocket.holder = holder;
    }
    this.#closeSessions((_holder, credential) => byToken.get(credential.token) === null);
  }

  #closeSessions(ended: (holder: SocketHolder, credential: SessionCredential) => boolean): void {
    for (const [client, openSocket] of this.#sockets) {
      if (ended(openSocket.holder, openSocket.credential)) {
        client.close(SESSION_ENDED_CLOSE_CODE, "Session ended");
      }
    }
  }
}

declare module "fastify" {
  interface FastifyInstance {
    /** The live-updates stream, for measurements and tests; modules publish through their port. */
    eventStream: EventStream;
  }
}

export interface EventStreamRegistration extends Omit<EventStreamDependencies, "log"> {
  /**
   * Where the stream hears of module switches, which it tells every member of, and of a member's
   * permission changes, which it tells that member of.
   */
  readonly events: DomainEventBus;
}

/**
 * Opens the event stream on the app's HTTP server, sends `module-switched` on every switch and
 * `permissions-changed` to the member on each change of theirs, and closes it all before the server
 * closes.
 */
export function registerEventStream(
  app: FastifyInstance,
  { events, ...dependencies }: EventStreamRegistration,
): EventStream {
  const stream = new EventStream({ ...dependencies, log: app.log });
  app.decorate("eventStream", stream);
  const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    stream.upgrade(request, socket, head, app.parseCookie(request.headers.cookie ?? ""));
  };
  app.server.on("upgrade", onUpgrade);
  const stopSwitches = events.subscribe(ModuleSwitched, ({ moduleKey, on }) => {
    stream.publishPlatform({ type: "module-switched", moduleKey, on }, { kind: "everyone" });
  });
  // Only the member it changed for, also when it dropped to none: the platform event skips the
  // module's own gate.
  const stopPermissions = events.subscribe(MemberPermissionChanged, ({ memberId, moduleKey }) => {
    stream.publishPlatform(
      { type: "permissions-changed", moduleKey },
      { kind: "members", memberIds: [memberId] },
    );
  });
  // preClose: the HTTP server's close waits for every open socket, so they close first.
  app.addHook("preClose", async () => {
    app.server.off("upgrade", onUpgrade);
    stopSwitches();
    stopPermissions();
    stream.close();
  });
  return stream;
}

function isConnection(holder: SocketHolder): holder is ConnectionCaller {
  return "connectionId" in holder;
}

/** What {@link SessionEndedHook} names the holder's session by: a connection is its own session. */
function sessionIdOf(holder: SocketHolder): string {
  return isConnection(holder) ? holder.connectionId : holder.sessionId;
}

function parseClientMessage(text: string): ClientMessage | undefined {
  try {
    const result = clientMessageSchema.safeParse(JSON.parse(text));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

function send(client: WebSocket, message: ServerMessage): void {
  sendRaw(client, JSON.stringify(message));
}

function sendRaw(client: WebSocket, message: string): void {
  if (client.readyState === WebSocket.OPEN) client.send(message);
}

/** Answers an upgrade that opens no socket, with the API version's headers and any body. */
function refuseUpgrade(
  socket: Duplex,
  status: string,
  headers: readonly string[],
  body?: { readonly mediaType: string; readonly text: string },
): void {
  const lines = [
    `HTTP/1.1 ${status}`,
    "Connection: close",
    ...headers,
    ...(body === undefined ? [] : [`Content-Type: ${body.mediaType}`]),
    `Content-Length: ${String(body === undefined ? 0 : Buffer.byteLength(body.text))}`,
  ];
  socket.end(`${lines.join("\r\n")}\r\n\r\n${body?.text ?? ""}`);
}

/** Headers as raw `Name: value` lines of an HTTP head. */
function headerLines(headers: Readonly<Record<string, string>>): string[] {
  return Object.entries(headers).map(([name, value]) => `${name}: ${value}`);
}
