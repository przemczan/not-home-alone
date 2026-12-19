import { writeFile } from "node:fs/promises";
import { MapSourceUnavailable } from "./domain/errors.ts";
import type { TileBox } from "./domain/map-area.ts";
import type { MapSources } from "./map-file-wiring.ts";
import type { MapBuild, MapExtractPlan } from "./ports/map-file.ts";

// What location gives other tests: map sources that reach no network.

export const FAKE_BUILD: MapBuild = {
  url: "https://build.protomaps.com/20261201.pmtiles",
  buildDate: "2026-12-01",
};

/**
 * A build catalog and an extractor in memory: plan sizes the file as {@link archive}, and write
 * writes it whole, reporting half of it first, then waits at {@link hold} while a test holds it.
 */
export class FakeMapSources implements MapSources {
  /** The archive every download writes; a test sets a real PMTiles archive to have tiles served. */
  archive: Uint8Array = new Uint8Array(1_000);
  /** The size plans answer; the archive's by default. */
  planBytes: number | undefined;
  build: MapBuild = FAKE_BUILD;
  /** Set, the catalog throws it, as when the build list can't be reached. */
  catalogFailure: Error | undefined;
  /** Set, write throws it after its first progress, leaving nothing at the path. */
  writeFailure: Error | undefined;
  /** Off, write only reports its progress, for a test whose paths are in memory. */
  writesFiles = true;
  /** The boxes of each plan made, in order. */
  readonly plans: (readonly TileBox[])[] = [];
  #held: Promise<void> | undefined;

  readonly catalog = {
    newest: async (): Promise<MapBuild> => {
      if (this.catalogFailure !== undefined) throw this.catalogFailure;
      return this.build;
    },
  };

  readonly extractor = {
    plan: async (build: MapBuild, boxes: readonly TileBox[]): Promise<MapExtractPlan> => {
      this.plans.push(boxes);
      return { build, bytes: this.planBytes ?? this.archive.byteLength };
    },
    write: async (
      plan: MapExtractPlan,
      path: string,
      onProgress: (bytesDone: number) => void,
    ): Promise<void> => {
      onProgress(Math.floor(plan.bytes / 2));
      await this.#held;
      if (this.writeFailure !== undefined) throw this.writeFailure;
      if (this.writesFiles) await writeFile(path, this.archive, { flag: "wx", mode: 0o600 });
      onProgress(plan.bytes);
    },
  };

  /** Makes the next writes wait halfway until the answer is called. */
  hold(): () => void {
    const { promise, resolve } = Promise.withResolvers<void>();
    this.#held = promise;
    return () => {
      this.#held = undefined;
      resolve();
    };
  }

  /** Makes the catalog unreachable. */
  unavailable(): void {
    this.catalogFailure = new MapSourceUnavailable("The map builds can't be reached.");
  }
}
