import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isSpoken, platformRoutes, type ApiMeta, type ApiVersion } from "@nothomealone/contracts";
import type { Config } from "../config.ts";
import { etagMatches } from "./byte-range.ts";
import { handle, type RouteHandlers } from "./routes.ts";

/** A committed OpenAPI file, read once at start, as it is served. */
export interface ServedOpenApiFile {
  readonly bytes: Buffer;
  /** A strong ETag from the bytes' hash, so a client rechecks for the price of a 304. */
  readonly etag: string;
}

/** Reads a committed OpenAPI file to serve it byte for byte, never generated again (0015). */
export async function loadOpenApiFile(path: string): Promise<ServedOpenApiFile> {
  const bytes = await readFile(path);
  return { bytes, etag: `"${createHash("sha256").update(bytes).digest("base64url")}"` };
}

export interface PlatformRouteDependencies {
  readonly config: Pick<Config, "defaultLanguage" | "demoMode">;
  /** The server's release, as `GET /api/meta` answers it. */
  readonly release: string;
  /** Every API version the code knows, as the contracts declare them. */
  readonly apiVersions: readonly ApiVersion[];
  /** The OpenAPI file of `v1`, the version the route table is. */
  readonly openApiFile: ServedOpenApiFile;
  /**
   * Whether the app may use passkeys natively: only on https, where Android checks the server's
   * `assetlinks.json` (docs/mobile-app/decisions/0025-native-passkeys-on-android.md).
   */
  readonly appPasskeys: boolean;
}

/**
 * The handlers of the platform's own routes: health, what anyone may know of the instance, the API
 * versions it speaks and the OpenAPI file.
 */
export function createPlatformHandlers(dependencies: PlatformRouteDependencies): RouteHandlers {
  const meta = apiMeta(dependencies.apiVersions, dependencies.release, dependencies.appPasskeys);
  const { bytes, etag } = dependencies.openApiFile;
  return {
    ...handle(platformRoutes.health, () => ({ status: 200, body: { status: "ok" } })),
    ...handle(platformRoutes.instance, () => ({
      status: 200,
      body: {
        defaultLanguage: dependencies.config.defaultLanguage,
        demoMode: dependencies.config.demoMode,
      },
    })),
    ...handle(platformRoutes.meta, () => ({ status: 200, body: meta })),
    ...handle(platformRoutes.openApiFile, ({ headers }, _context, { reply }) => {
      const ifNoneMatch = headers["if-none-match"];
      if (ifNoneMatch !== undefined && etagMatches(ifNoneMatch, etag, "weak")) {
        return { status: 304, headers: { etag } };
      }
      return reply.code(200).headers({ etag, "content-type": "application/json" }).send(bytes);
    }),
  };
}

/**
 * Only the versions the server speaks, each deprecated one with its sunset, the release (0014), and
 * whether the app may use passkeys natively.
 */
function apiMeta(versions: readonly ApiVersion[], release: string, appPasskeys: boolean): ApiMeta {
  return {
    apiVersions: versions
      .filter((version) => isSpoken(version))
      .map((version) =>
        version.state === "deprecated"
          ? { version: version.version, sunset: version.sunset }
          : { version: version.version },
      ),
    release,
    appPasskeys,
  };
}
