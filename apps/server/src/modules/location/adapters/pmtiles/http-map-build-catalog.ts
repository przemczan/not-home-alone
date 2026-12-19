import { PMTiles } from "pmtiles";
import { systemClock, type Clock } from "../../../../platform/clock.ts";
import { LocationError, MapSourceUnavailable } from "../../domain/errors.ts";
import type { MapBuild, MapBuildCatalog } from "../../ports/map-file.ts";
import { HttpRangeSource, type Fetch } from "./http-range-source.ts";
import { decompress } from "./pmtiles-reading.ts";

/**
 * The tileset schema's major version the builds must have. It pairs with the pinned
 * `@protomaps/basemaps` 5.x style: Protomaps versions "Styles" and "Tiles" apart (see its
 * CHANGELOG), and styles 5 draw tiles 4. Raise both together.
 */
export const TILESET_SCHEMA_MAJOR = 4;

export const BUILDS_URL = "https://build-metadata.protomaps.dev/builds.json";
export const BUILDS_BASE_URL = "https://build.protomaps.com/";

const BUILD_KEY = /^(\d{4})(\d{2})(\d{2})\.pmtiles$/;

export interface HttpMapBuildCatalogOptions {
  readonly fetch?: Fetch;
  readonly userAgent: string;
  /** The project's or the family's own copy of a build, used instead of Protomaps' list. */
  readonly overrideUrl?: string;
  readonly clock?: Clock;
}

/**
 * The newest Protomaps daily build whose tileset schema the style draws, from Protomaps' list of
 * builds; or the one build at `overrideUrl`, its day read from its metadata (the OSM replication
 * time Planetiler records), else from a `YYYYMMDD` in its file name, else today.
 */
export class HttpMapBuildCatalog implements MapBuildCatalog {
  readonly #fetch: Fetch;
  readonly #userAgent: string;
  readonly #overrideUrl: string | undefined;
  readonly #clock: Clock;

  constructor(options: HttpMapBuildCatalogOptions) {
    this.#fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.#userAgent = options.userAgent;
    this.#overrideUrl = options.overrideUrl;
    this.#clock = options.clock ?? systemClock;
  }

  async newest(): Promise<MapBuild> {
    if (this.#overrideUrl !== undefined) {
      return { url: this.#overrideUrl, buildDate: await this.#overrideDate(this.#overrideUrl) };
    }
    const builds = await this.#listBuilds();
    const newest = builds
      .filter((build) => majorOf(build.version) === TILESET_SCHEMA_MAJOR)
      .map((build) => ({ key: build.key, date: dateOfKey(build.key) }))
      .filter((build): build is { key: string; date: string } => build.date !== undefined)
      .toSorted((a, b) => b.date.localeCompare(a.date))
      .at(0);
    if (newest === undefined) {
      throw new MapSourceUnavailable(
        `No map build has tileset schema ${String(TILESET_SCHEMA_MAJOR)}.x, which the map style draws.`,
      );
    }
    return { url: `${BUILDS_BASE_URL}${newest.key}`, buildDate: newest.date };
  }

  async #listBuilds(): Promise<readonly { key: string; version: string }[]> {
    let body: unknown;
    try {
      const response = await this.#fetch(BUILDS_URL, {
        headers: { "User-Agent": this.#userAgent, Accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error(`HTTP ${String(response.status)}`);
      }
      body = await response.json();
    } catch (error) {
      throw new MapSourceUnavailable(
        `The list of map builds can't be read: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
    if (!Array.isArray(body))
      throw new MapSourceUnavailable("The list of map builds isn't a list.");
    return body.flatMap((item: unknown) => {
      if (!isRecord(item)) return [];
      const { key, version } = item;
      return typeof key === "string" && typeof version === "string" ? [{ key, version }] : [];
    });
  }

  /**
   * The override build's day: its metadata's, its file name's, or today's, in that order. A build
   * whose metadata names another tileset schema is refused, as the style can't draw it; one that
   * names none is taken.
   */
  async #overrideDate(url: string): Promise<string> {
    const source = new HttpRangeSource({ url, fetch: this.#fetch, userAgent: this.#userAgent });
    let metadata: unknown;
    try {
      metadata = await new PMTiles(source, undefined, decompress).getMetadata();
    } catch (error) {
      if (error instanceof LocationError) throw error;
      throw new MapSourceUnavailable(`${url} isn't a PMTiles archive that can be read.`, {
        cause: error,
      });
    }
    const version = isRecord(metadata) ? metadata["version"] : undefined;
    if (typeof version === "string" && majorOf(version) !== TILESET_SCHEMA_MAJOR) {
      throw new MapSourceUnavailable(
        `${url} has tileset schema ${version}, not ${String(TILESET_SCHEMA_MAJOR)}.x, which the map style draws.`,
      );
    }
    const fileName = new URL(url).pathname.split("/").at(-1) ?? "";
    return (
      dateOfMetadata(metadata) ??
      dateOfDigits(/(\d{8})/.exec(fileName)?.[1]) ??
      this.#clock.now().toISOString().slice(0, 10)
    );
  }
}

function majorOf(version: string): number | undefined {
  const major = /^(\d+)\./.exec(version)?.[1];
  return major === undefined ? undefined : Number(major);
}

function dateOfKey(key: string): string | undefined {
  return BUILD_KEY.test(key) ? dateOfDigits(key.slice(0, 8)) : undefined;
}

/** `YYYYMMDD` as `YYYY-MM-DD`, when it is a real day. */
function dateOfDigits(digits: string | undefined): string | undefined {
  if (digits === undefined) return undefined;
  const date = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  return isDay(date) ? date : undefined;
}

/** Planetiler records when the OSM data it read was replicated, the day the build's map shows. */
function dateOfMetadata(metadata: unknown): string | undefined {
  if (!isRecord(metadata)) return undefined;
  const time = metadata["planetiler:osm:osmosisreplicationtime"];
  if (typeof time !== "string") return undefined;
  const date = time.slice(0, 10);
  return isDay(date) ? date : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDay(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(date);
}
