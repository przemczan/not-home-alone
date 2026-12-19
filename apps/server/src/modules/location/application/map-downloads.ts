import { basename } from "node:path";
import {
  MapDownloadRunning,
  MapSourceChanged,
  MapSourceUnavailable,
  NotEnoughSpace,
} from "../domain/errors.ts";
import { mapAreaKey, tileBoxesOf, type MapArea } from "../domain/map-area.ts";
import type { Clock } from "../ports/clock.ts";
import type {
  HeldMapDownloadLock,
  InstalledMapFile,
  MapBuildCatalog,
  MapDiskSpace,
  MapDownloadLock,
  MapExtractor,
  MapExtractPlan,
  MapFileReload,
  MapFileShelf,
} from "../ports/map-file.ts";

/** What the area's map file takes, shown before downloading. */
export interface MapSize {
  readonly bytes: number;
  readonly freeBytes: number;
  readonly reserveBytes: number;
  /** The day of the build it would be cut from, `YYYY-MM-DD`. */
  readonly buildDate: string;
}

export type MapDownloadFailure =
  "not-enough-space" | "source-unavailable" | "source-changed" | "check-failed";

/** The newest map download that hasn't finished well; none once it has. */
export type MapDownloadState =
  | {
      readonly state: "running";
      readonly area: MapArea;
      readonly bytesDone: number;
      readonly bytesTotal: number;
      readonly startedAt: Date;
    }
  | {
      readonly state: "failed";
      readonly area: MapArea;
      readonly reason: MapDownloadFailure;
      readonly failedAt: Date;
    };

/** Where a download's failures and installs are logged; pino's logger is one. */
export interface MapDownloadLog {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
}

export interface MapDownloadsDependencies {
  readonly catalog: MapBuildCatalog;
  readonly extractor: MapExtractor;
  readonly files: MapFileShelf;
  /** The tile reader of this process; the admin command's process has none. */
  readonly reload?: MapFileReload;
  readonly diskSpace: MapDiskSpace;
  readonly lock: MapDownloadLock;
  readonly clock: Clock;
  readonly log: MapDownloadLog;
}

/**
 * How long a measured plan is kept for the download that follows it: long enough for an admin to
 * read the size and decide, short enough that the build it pins is still served.
 */
const PLAN_KEPT_MS = 30 * 60 * 1000;
/**
 * Plans kept at once: each holds the cut file's whole layout, megabytes for a full-detail
 * country, and an admin compares a few areas at most.
 */
const PLANS_KEPT = 3;

interface KeptPlan {
  readonly key: string;
  readonly plan: MapExtractPlan;
  readonly madeAt: number;
}

/**
 * Measures and downloads the family's map file (docs/location/maps.md#the-map-file), for the
 * module's settings and for the admin command. One download runs at a time over both processes,
 * under the lock in the maps folder. A download never leaves less free space than the upload
 * reserve; it writes the new file beside the one serving, which keeps serving until the new one is
 * whole, checked and installed.
 */
export class MapDownloads {
  readonly #dependencies: MapDownloadsDependencies;
  #plans: readonly KeptPlan[] = [];
  #state: MapDownloadState | null = null;
  #running: Promise<void> | undefined;

  constructor(dependencies: MapDownloadsDependencies) {
    this.#dependencies = dependencies;
  }

  /** The download running or failed in this process; null when none, or once one finished well. */
  state(): MapDownloadState | null {
    return this.#state;
  }

  /**
   * The size of the area's map file from the newest build, with the free space and the reserve.
   * Throws InvalidMapArea or MapSourceUnavailable.
   */
  async measure(area: MapArea): Promise<MapSize> {
    const plan = await this.#plan(area);
    return this.#sizeOf(plan);
  }

  /**
   * Starts the area's download and answers once it runs: the write goes on in the background, its
   * progress and failure in {@link state}. Throws MapDownloadRunning while another download runs
   * here or in the admin command, NotEnoughSpace, InvalidMapArea or MapSourceUnavailable.
   */
  async start(area: MapArea): Promise<void> {
    const { lock, plan } = await this.#prepare(area);
    // Its failure is in the state and the log. A server stopping cuts it off: the old file keeps
    // serving, and the next start sweeps what it left.
    this.#running = this.#write(area, plan, () => undefined)
      .then(
        () => undefined,
        () => undefined,
      )
      .finally(() => {
        lock.release();
        this.#running = undefined;
      });
  }

  /**
   * Downloads the area's map file and answers once it is installed, as the admin command does;
   * `onProgress` hears each step. Throws what {@link start} throws, and MapSourceChanged,
   * MapSourceUnavailable, MapCheckFailed or NotEnoughSpace from the write.
   */
  async download(
    area: MapArea,
    onProgress: (bytesDone: number, bytesTotal: number) => void,
  ): Promise<InstalledMapFile> {
    const { lock, plan } = await this.#prepare(area);
    try {
      return await this.#write(area, plan, onProgress);
    } finally {
      lock.release();
    }
  }

  /** Waits for the background download, if one runs. */
  async idle(): Promise<void> {
    await this.#running;
  }

  /** The map file in use; undefined before the first download. */
  current(): InstalledMapFile | undefined {
    return this.#dependencies.files.current();
  }

  async #prepare(area: MapArea): Promise<{ lock: HeldMapDownloadLock; plan: MapExtractPlan }> {
    // Checked before the lock, so a bad area is refused as such while a download runs too.
    tileBoxesOf(area);
    if (this.#running !== undefined) throw new MapDownloadRunning();
    const lock = this.#dependencies.lock.take();
    if (lock === undefined) throw new MapDownloadRunning();
    try {
      const plan = await this.#plan(area);
      const size = await this.#sizeOf(plan);
      if (size.freeBytes - size.bytes < size.reserveBytes) throw new NotEnoughSpace();
      return { lock, plan };
    } catch (error) {
      lock.release();
      throw error;
    }
  }

  async #write(
    area: MapArea,
    plan: MapExtractPlan,
    onProgress: (bytesDone: number, bytesTotal: number) => void,
  ): Promise<InstalledMapFile> {
    const { extractor, files, clock, log } = this.#dependencies;
    const startedAt = clock.now();
    const running = { state: "running", area, bytesTotal: plan.bytes, startedAt } as const;
    this.#state = { ...running, bytesDone: 0 };
    try {
      const path = files.newFilePath();
      await extractor.write(plan, path, (bytesDone) => {
        this.#state = { ...running, bytesDone };
        onProgress(bytesDone, plan.bytes);
      });
      const installed: InstalledMapFile = {
        area,
        buildDate: plan.build.buildDate,
        sourceUrl: plan.build.url,
        bytes: plan.bytes,
        downloadedAt: clock.now().toISOString(),
      };
      await files.install({ ...installed, fileName: basename(path) });
      this.#dependencies.reload?.reload();
      this.#state = null;
      log.info({ buildDate: installed.buildDate, bytes: installed.bytes }, "Map file installed");
      await this.#checkFreeSpace();
      return installed;
    } catch (error) {
      const reason = failureOf(error);
      this.#state = { state: "failed", area, reason, failedAt: clock.now() };
      log.error({ err: error, reason }, "The map download failed");
      throw error;
    } finally {
      this.#forget(plan);
    }
  }

  /** The free space alert, now the map file takes its share; its failure fails no download. */
  async #checkFreeSpace(): Promise<void> {
    try {
      await this.#dependencies.diskSpace.checkFreeSpace();
    } catch (error) {
      this.#dependencies.log.error(
        { err: error },
        "The free space check after a map download failed",
      );
    }
  }

  async #sizeOf(plan: MapExtractPlan): Promise<MapSize> {
    const { diskSpace } = this.#dependencies;
    return {
      bytes: plan.bytes,
      freeBytes: await diskSpace.freeBytes(),
      reserveBytes: diskSpace.reserveBytes(),
      buildDate: plan.build.buildDate,
    };
  }

  /**
   * The area's plan from the newest build: the one measured lately when the build is still the
   * newest, so the download that follows a measure doesn't read the build's directories again.
   */
  async #plan(area: MapArea): Promise<MapExtractPlan> {
    const boxes = tileBoxesOf(area);
    const build = await this.#dependencies.catalog.newest();
    const key = `${build.url}\n${mapAreaKey(area)}`;
    const now = this.#dependencies.clock.now().getTime();
    this.#plans = this.#plans.filter((kept) => now - kept.madeAt < PLAN_KEPT_MS);
    const kept = this.#plans.find((each) => each.key === key);
    if (kept !== undefined) return kept.plan;
    const plan = await this.#dependencies.extractor.plan(build, boxes);
    this.#plans = [{ key, plan, madeAt: now }, ...this.#plans].slice(0, PLANS_KEPT);
    return plan;
  }

  /**
   * A plan written once, or tried and failed, is done: the next download of the area plans afresh,
   * so a build changed under a failed one is read again rather than pinned to its old ETag.
   */
  #forget(plan: MapExtractPlan): void {
    this.#plans = this.#plans.filter((kept) => kept.plan !== plan);
  }
}

/**
 * Why a download stopped, as the settings show it. MapCheckFailed is `check-failed`, and so is an
 * error of no known kind, such as a file the folder refused: either way the new file never became
 * whole and checked, and the one before it keeps serving. The log holds the error itself.
 */
function failureOf(error: unknown): MapDownloadFailure {
  if (error instanceof NotEnoughSpace || isOutOfSpace(error)) return "not-enough-space";
  if (error instanceof MapSourceChanged) return "source-changed";
  if (error instanceof MapSourceUnavailable) return "source-unavailable";
  return "check-failed";
}

/** The data volume filled up during the write, past the measured free space. */
function isOutOfSpace(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOSPC";
}
