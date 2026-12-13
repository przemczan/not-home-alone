import { GIB } from "@nothomealone/contracts";
import { eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { freeSpaceAlerts } from "../database/schema.ts";
import type { Logger } from "../logger.ts";
import type { NotificationDelivery } from "../notifications/notification-delivery.ts";
import { FREE_SPACE_LOW } from "../notifications/platform-notification-types.ts";
import type { FileSettings } from "./file-settings.ts";
import type { FreeSpace } from "./free-space.ts";

/** Where the alert leads: the file settings, which show the free space and the reserve. */
const FILE_SETTINGS_PATH = "/settings/files";

/**
 * How far past a line free space must recover before the line fires again, as a share of the
 * reserve (about 100 MB by default), so a disk hovering at a line doesn't alert again and again.
 */
export const FREE_SPACE_REARM_SHARE = 0.05;

/** The line crossed, which picks the alert's texts. */
export type FreeSpaceLine = "twiceReserve" | "reserve";

interface FiredLines {
  readonly twiceReserveFiredAt: Date | null;
  readonly reserveFiredAt: Date | null;
}

const NONE_FIRED: FiredLines = { twiceReserveFiredAt: null, reserveFiredAt: null };

export interface FreeSpaceWatchDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly freeSpace: FreeSpace;
  /** Read on every check, so a changed reserve moves the lines. */
  readonly fileSettings: Pick<FileSettings, "current">;
  readonly delivery: Pick<NotificationDelivery, "deliver">;
  readonly clock: Clock;
  readonly logger: Logger;
}

/**
 * Alerts admins when the data volume's free space runs low
 * (docs/installation/decisions/0017-free-space-alert.md): once under twice the upload reserve, and
 * once under the reserve, when uploads stop. A fired line stays quiet until free space recovers
 * past it by {@link FREE_SPACE_REARM_SHARE} of the reserve; which lines fired is stored, so a
 * restart doesn't alert again.
 */
export class FreeSpaceWatch {
  readonly #dependencies: FreeSpaceWatchDependencies;
  #checking: Promise<void> = Promise.resolve();

  constructor(dependencies: FreeSpaceWatchDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Reads the free space and alerts on a line crossed. The server runs it at start and hourly, on
   * an upload refused for the reserve, and the backup run after each backup. Checks run one after
   * another, so two at once never alert twice. An unreadable volume or a failed delivery is logged;
   * it rejects only when the database fails.
   */
  check(): Promise<void> {
    const checked = this.#checking.then(() => this.#checkNow());
    // The next check waits for this one, never fails with it.
    this.#checking = checked.catch(() => undefined);
    return checked;
  }

  async #checkNow(): Promise<void> {
    const { freeSpace, fileSettings, logger } = this.#dependencies;
    let freeBytes: number;
    try {
      freeBytes = await freeSpace.availableBytes();
    } catch (error) {
      logger.error({ err: error }, "The data volume's free space couldn't be read");
      return;
    }
    const reserveBytes = fileSettings.current().freeSpaceReserveBytes;
    const fired = this.#firedLines();
    const { lines, crossed } = nextLines(
      fired,
      freeBytes,
      reserveBytes,
      this.#dependencies.clock.now(),
    );
    if (
      lines.twiceReserveFiredAt !== fired.twiceReserveFiredAt ||
      lines.reserveFiredAt !== fired.reserveFiredAt
    ) {
      this.#saveFiredLines(lines);
    }
    if (crossed !== null) await this.#alert(crossed, freeBytes, reserveBytes);
  }

  async #alert(line: FreeSpaceLine, freeBytes: number, reserveBytes: number): Promise<void> {
    const { delivery, logger } = this.#dependencies;
    try {
      await delivery.deliver({
        type: FREE_SPACE_LOW,
        recipients: { kind: "admins" },
        params: {
          context: line,
          free: gigabytesOf(freeBytes),
          reserve: gigabytesOf(reserveBytes),
        },
        link: FILE_SETTINGS_PATH,
      });
    } catch (error) {
      logger.error({ err: error, line }, "The free space low alert couldn't be sent");
    }
  }

  #firedLines(): FiredLines {
    const { db, familyId } = this.#dependencies;
    return (
      db
        .select({
          twiceReserveFiredAt: freeSpaceAlerts.twiceReserveFiredAt,
          reserveFiredAt: freeSpaceAlerts.reserveFiredAt,
        })
        .from(freeSpaceAlerts)
        .where(eq(freeSpaceAlerts.familyId, familyId))
        .get() ?? NONE_FIRED
    );
  }

  #saveFiredLines(lines: FiredLines): void {
    const { db, familyId } = this.#dependencies;
    db.insert(freeSpaceAlerts)
      .values({ familyId, ...lines })
      .onConflictDoUpdate({ target: freeSpaceAlerts.familyId, set: lines })
      .run();
  }
}

/**
 * The lines after a reading: each fired line re-armed once free space is back past it by the
 * margin, then the lowest armed line free space is under fired, which marks the line above it
 * fired too, so a single drop under both sends one alert.
 */
function nextLines(
  fired: FiredLines,
  freeBytes: number,
  reserveBytes: number,
  now: Date,
): { readonly lines: FiredLines; readonly crossed: FreeSpaceLine | null } {
  const twiceReserveBytes = 2 * reserveBytes;
  const rearmBytes = FREE_SPACE_REARM_SHARE * reserveBytes;
  const twiceReserveFiredAt =
    fired.twiceReserveFiredAt !== null && freeBytes >= twiceReserveBytes + rearmBytes
      ? null
      : fired.twiceReserveFiredAt;
  const reserveFiredAt =
    fired.reserveFiredAt !== null && freeBytes >= reserveBytes + rearmBytes
      ? null
      : fired.reserveFiredAt;
  if (reserveFiredAt === null && freeBytes < reserveBytes) {
    return {
      lines: { twiceReserveFiredAt: twiceReserveFiredAt ?? now, reserveFiredAt: now },
      crossed: "reserve",
    };
  }
  if (twiceReserveFiredAt === null && freeBytes < twiceReserveBytes) {
    return { lines: { twiceReserveFiredAt: now, reserveFiredAt }, crossed: "twiceReserve" };
  }
  return { lines: { twiceReserveFiredAt, reserveFiredAt }, crossed: null };
}

/** Bytes as GB with one decimal, as the alert's texts show them. */
function gigabytesOf(bytes: number): number {
  return Math.round((bytes / GIB) * 10) / 10;
}
