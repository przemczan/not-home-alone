import { pino, type DestinationStream, type Logger as PinoLogger } from "pino";
import type { LogLevel } from "./config.ts";

export type Logger = PinoLogger;

/** What the request serializer reads of a Fastify request. */
interface LoggedRequest {
  readonly method?: string;
  readonly url?: string;
  readonly host?: string;
  readonly ip?: string;
  readonly socket?: { readonly remotePort?: number | undefined } | null;
}

/**
 * The calendar feed's path, whose last segment is `<public id>_<secret>`
 * (docs/calendar/decisions/0013-ical-feed-as-built.md): the secret is the only key to the feed.
 * Only what can be a public id is kept, 12 of `[a-z0-9]`, so a token whose `_` came
 * percent-encoded is cut there too.
 */
const FEED_TOKEN_IN_PATH = /(\/calendar\/feed\/)([a-z0-9]{0,12})[^/?#]*/gu;

/**
 * The path with any feed link cut to its public id and `…`, so no log line holds a feed's secret
 * (docs/calendar/decisions/0003-feed-secret-link.md).
 */
export function redactedUrl(url: string): string {
  return url.replace(FEED_TOKEN_IN_PATH, "$1$2…");
}

/**
 * Fastify's own request serializer, with the URL redacted. Fastify merges the instance's serializers
 * over its own when given a `loggerInstance`, so this one is what every request line logs.
 */
function serializedRequest(request: LoggedRequest): Record<string, unknown> {
  return {
    method: request.method,
    url: request.url === undefined ? undefined : redactedUrl(request.url),
    host: request.host,
    remoteAddress: request.ip,
    remotePort: request.socket?.remotePort,
  };
}

/** JSON lines to stdout, which journald collects (docs/installation/install-script.md). */
export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  const options = { level, serializers: { req: serializedRequest } };
  return destination === undefined ? pino(options) : pino(options, destination);
}
