import { describe, expect, it } from "vitest";
import {
  archiveName,
  fileTimestamp,
  incomingSnapshotName,
  parseArchiveName,
  parseSnapshotName,
  snapshotName,
} from "./layout.ts";

const at = new Date("2026-12-12T14:35:00.123Z");

describe("snapshot names", () => {
  it("round-trips each kind and its time", () => {
    for (const kind of ["daily", "manual", "pre-update", "pre-restore"] as const) {
      const name = snapshotName(kind, at);
      expect(parseSnapshotName(name)).toEqual({ kind, takenAt: at });
    }
    expect(snapshotName("daily", at)).toBe("daily-20261212T143500123Z");
    expect(fileTimestamp(at)).toBe("20261212T143500123Z");
  });

  it("rejects dates that aren't, and names that aren't snapshots", () => {
    for (const name of [
      "daily-20261312T143500123Z",
      "daily-20260231T143500123Z",
      "daily-20261212T253500123Z",
      "weekly-20261212T143500123Z",
      "daily-20261212T143500123",
      "pre-migration-20261212T143500123Z.sqlite",
      incomingSnapshotName("daily-20261212T143500123Z"),
      "daily-20261212T143500123Z.tar",
    ]) {
      expect(parseSnapshotName(name), name).toBeUndefined();
    }
  });
});

describe("archive names", () => {
  it("round-trips the time", () => {
    expect(archiveName(at)).toBe("nothomealone-20261212T143500123Z.tar");
    expect(parseArchiveName(archiveName(at))).toEqual(at);
  });

  it("rejects partial archives, bad dates and foreign names", () => {
    for (const name of [
      "nothomealone-20261212T143500123Z.tar.partial",
      "nothomealone-20260230T143500123Z.tar",
      "nothomealone-20261212T143500123Z.tgz",
      "other-20261212T143500123Z.tar",
      "daily-20261212T143500123Z",
    ]) {
      expect(parseArchiveName(name), name).toBeUndefined();
    }
  });
});
