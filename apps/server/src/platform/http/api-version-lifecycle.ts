import { problemTypes, type ApiVersion, type IsoDate } from "@nothomealone/contracts";
import type { FastifyInstance } from "fastify";
import { HttpProblem } from "./problems.ts";

/** A path under an API version, such as `/api/v1/...`, with the version's name captured. */
const VERSIONED_PATH = /^\/api\/(v[0-9]+)(?:[/?]|$)/;

/**
 * How each API version answers in its lifetime (docs/architecture/decisions/0014-telling-old-apps-to-update.md):
 * a deprecated one's answers carry `Deprecation` and `Sunset`, and a retired one answers
 * `api-version-retired` to everything. Keyed on the path alone, so it covers every answer under a
 * version, routes, uploads, problems and the live-updates socket's upgrade alike.
 */
export class ApiVersionLifecycle {
  readonly #versions: ReadonlyMap<string, ApiVersion>;
  readonly #deprecationHeaders: ReadonlyMap<string, Readonly<Record<string, string>>>;

  constructor(versions: readonly ApiVersion[]) {
    this.#versions = new Map(versions.map((version) => [version.version, version]));
    this.#deprecationHeaders = new Map(
      versions.flatMap((version) =>
        version.state === "deprecated"
          ? [
              [
                version.version,
                {
                  // RFC 9745: a structured-field date, in seconds since the epoch.
                  deprecation: `@${String(dateOf(version.deprecation).getTime() / 1000)}`,
                  // RFC 8594: an HTTP-date.
                  sunset: dateOf(version.sunset).toUTCString(),
                },
              ],
            ]
          : [],
      ),
    );
  }

  /** The `Deprecation` and `Sunset` headers of the URL's version when it is deprecated; else none. */
  headersFor(url: string): Readonly<Record<string, string>> {
    const name = versionNameOf(url);
    return (name === undefined ? undefined : this.#deprecationHeaders.get(name)) ?? {};
  }

  /** The retired version the URL is under, or undefined when it is under none. */
  retiredVersionOf(url: string): ApiVersion | undefined {
    const name = versionNameOf(url);
    const version = name === undefined ? undefined : this.#versions.get(name);
    return version?.state === "retired" ? version : undefined;
  }
}

function versionNameOf(url: string): string | undefined {
  return VERSIONED_PATH.exec(url)?.[1];
}

/** Midnight UTC of a declared date; a date that isn't one stops the server at start. */
function dateOf(isoDate: IsoDate): Date {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`${isoDate} is not a date`);
  return date;
}

/** The problem a request under a retired version answers with. */
export function apiVersionRetired(version: ApiVersion): HttpProblem {
  return new HttpProblem(410, problemTypes.apiVersionRetired, {
    detail: `API ${version.version} is retired; GET /api/meta names the versions served.`,
  });
}

/** The same problem as the body of a refused WebSocket upgrade, which no Fastify reply carries. */
export function apiVersionRetiredBody(version: ApiVersion): string {
  return JSON.stringify(apiVersionRetired(version).toProblem());
}

/**
 * Answers a retired version's requests with 410 before anything else runs, and adds a deprecated
 * version's headers to every answer of it, problems and 404s included.
 */
export function registerApiVersionLifecycle(
  app: FastifyInstance,
  lifecycle: ApiVersionLifecycle,
): void {
  app.addHook("onRequest", async (request) => {
    const retired = lifecycle.retiredVersionOf(request.url);
    if (retired !== undefined) throw apiVersionRetired(retired);
  });
  app.addHook("onSend", async (request, reply) => {
    void reply.headers(lifecycle.headersFor(request.url));
  });
}
