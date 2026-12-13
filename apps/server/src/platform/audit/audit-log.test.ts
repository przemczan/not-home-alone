import { AUDIT_LOG_PAGE_SIZE } from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase, silentLogger } from "../../test-support/test-app.ts";
import { ensureInstanceFamily } from "../family.ts";
import { NO_AUDIT_ORIGIN, type AuditOrigin, type NewAuditEntry } from "./audit-entry.ts";
import { AuditLog, InvalidAuditCursorError } from "./audit-log.ts";
import { AuditRetention } from "./audit-retention.ts";

function setup() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const auditLog = new AuditLog({ db: database.db, familyId, clock });
  return { auditLog, clock };
}

const clientOrigin: AuditOrigin = { ip: "203.0.113.7", userAgent: "test-agent" };

function signInFailed(targetMemberId: string | null = null): NewAuditEntry {
  return {
    type: "sign-in.failed",
    details: {},
    actor: { kind: "anonymous" },
    targetMemberId,
    outcome: "failed",
    origin: clientOrigin,
  };
}

/** An entry the types refuse, as a bug or a caller ignoring them would hand it over. */
function refusedByTypes(entry: object): NewAuditEntry {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an entry the types refuse.
  return entry as NewAuditEntry;
}

function signedOut(memberId: string): NewAuditEntry {
  return {
    type: "sign-out",
    details: {},
    actor: { kind: "member", memberId },
    targetMemberId: memberId,
    outcome: "succeeded",
    origin: NO_AUDIT_ORIGIN,
  };
}

/** Three entries at 09:00, 09:10 and 09:20: a failed sign-in, a sign-out and a set-up link. */
function filledLog(): AuditLog {
  const { auditLog, clock } = setup();
  auditLog.record(signInFailed("m1"));
  clock.advance({ minutes: 10 });
  auditLog.record(signedOut("m2"));
  clock.advance({ minutes: 10 });
  auditLog.record({
    type: "setup-link.issued",
    details: { purpose: "member", expiresAt: "2026-03-02T09:00:00.000Z" },
    actor: { kind: "member", memberId: "m2" },
    targetMemberId: "m3",
    outcome: "succeeded",
    origin: NO_AUDIT_ORIGIN,
  });
  return auditLog;
}

function typesOf(page: { entries: { type: string }[] }): string[] {
  return page.entries.map((entry) => entry.type);
}

describe("AuditLog", () => {
  it("records an entry and lists it as the API answers it", () => {
    const { auditLog, clock } = setup();
    auditLog.record({
      type: "sign-in.rate-limited",
      details: { limit: "address", retryAfterSeconds: 3 },
      actor: { kind: "anonymous" },
      targetMemberId: "m1",
      outcome: "refused",
      origin: clientOrigin,
    });

    const page = auditLog.list({});

    expect(page.nextCursor).toBeNull();
    expect(page.entries).toHaveLength(1);
    expect(page.entries[0]).toMatchObject({
      type: "sign-in.rate-limited",
      at: clock.now().toISOString(),
      actor: { kind: "anonymous", memberId: null },
      targetMemberId: "m1",
      outcome: "refused",
      ip: "203.0.113.7",
      userAgent: "test-agent",
      details: { limit: "address", retryAfterSeconds: 3 },
    });
  });

  it("keeps a member actor's id and a missing origin as nulls", () => {
    const { auditLog } = setup();
    auditLog.record(signedOut("m1"));

    expect(auditLog.list({}).entries[0]).toMatchObject({
      actor: { kind: "member", memberId: "m1" },
      ip: null,
      userAgent: null,
    });
  });

  it("refuses details that don't match their type's schema, and stores nothing", () => {
    const { auditLog } = setup();

    expect(() => {
      auditLog.record(refusedByTypes({ ...signInFailed(), details: { password: "hunter2" } }));
    }).toThrow(/unrecognized/i);
    expect(() => {
      auditLog.record(
        refusedByTypes({
          ...signInFailed(),
          type: "sign-in.rate-limited",
          details: { limit: "address" },
        }),
      );
    }).toThrow(/retryAfterSeconds/);
    expect(auditLog.list({}).entries).toEqual([]);
  });

  it("lists newest first", () => {
    const { auditLog, clock } = setup();
    auditLog.record(signedOut("first"));
    clock.advance({ minutes: 1 });
    auditLog.record(signedOut("second"));
    clock.advance({ minutes: 1 });
    auditLog.record(signedOut("third"));

    expect(auditLog.list({}).entries.map((entry) => entry.targetMemberId)).toEqual([
      "third",
      "second",
      "first",
    ]);
  });

  describe("filters", () => {
    it("by types", () => {
      const auditLog = filledLog();
      expect(typesOf(auditLog.list({ types: ["sign-out", "sign-in.failed"] }))).toEqual([
        "sign-out",
        "sign-in.failed",
      ]);
      expect(typesOf(auditLog.list({ types: ["module.switched"] }))).toEqual([]);
    });

    it("by member, as actor or target", () => {
      const auditLog = filledLog();
      expect(typesOf(auditLog.list({ memberId: "m2" }))).toEqual(["setup-link.issued", "sign-out"]);
      expect(typesOf(auditLog.list({ memberId: "m3" }))).toEqual(["setup-link.issued"]);
      expect(typesOf(auditLog.list({ memberId: "m1" }))).toEqual(["sign-in.failed"]);
    });

    it("by target member alone", () => {
      const auditLog = filledLog();
      expect(typesOf(auditLog.list({ targetMemberId: "m2" }))).toEqual(["sign-out"]);
    });

    it("by outcome", () => {
      const auditLog = filledLog();
      expect(typesOf(auditLog.list({ outcome: "failed" }))).toEqual(["sign-in.failed"]);
      expect(typesOf(auditLog.list({ outcome: "refused" }))).toEqual([]);
    });

    it("by from (inclusive) and to (exclusive)", () => {
      const auditLog = filledLog();
      expect(typesOf(auditLog.list({ from: new Date("2026-03-01T09:10:00.000Z") }))).toEqual([
        "setup-link.issued",
        "sign-out",
      ]);
      expect(typesOf(auditLog.list({ to: new Date("2026-03-01T09:10:00.000Z") }))).toEqual([
        "sign-in.failed",
      ]);
      expect(
        typesOf(
          auditLog.list({
            from: new Date("2026-03-01T09:10:00.000Z"),
            to: new Date("2026-03-01T09:20:00.000Z"),
          }),
        ),
      ).toEqual(["sign-out"]);
    });

    it("each narrowing the others", () => {
      const auditLog = filledLog();
      expect(typesOf(auditLog.list({ memberId: "m2", types: ["sign-out"] }))).toEqual(["sign-out"]);
      expect(typesOf(auditLog.list({ memberId: "m1", types: ["sign-out"] }))).toEqual([]);
    });
  });

  describe("paging", () => {
    it("pages by an opaque cursor, newest first, with null on the last page", () => {
      const { auditLog, clock } = setup();
      const total = AUDIT_LOG_PAGE_SIZE * 2 + 5;
      for (let i = 0; i < total; i += 1) {
        auditLog.record(signedOut(`m${i}`));
        clock.advance({ ms: 1 });
      }

      const first = auditLog.list({});
      expect(first.entries).toHaveLength(AUDIT_LOG_PAGE_SIZE);
      expect(first.nextCursor).not.toBeNull();
      const second = auditLog.list({}, first.nextCursor ?? undefined);
      expect(second.entries).toHaveLength(AUDIT_LOG_PAGE_SIZE);
      expect(second.nextCursor).not.toBeNull();
      const third = auditLog.list({}, second.nextCursor ?? undefined);
      expect(third.entries).toHaveLength(5);
      expect(third.nextCursor).toBeNull();

      const ids = [...first.entries, ...second.entries, ...third.entries].map(
        (entry) => entry.targetMemberId,
      );
      expect(ids).toEqual(Array.from({ length: total }, (_, i) => `m${total - 1 - i}`));
    });

    it("has no next cursor when the entries fill exactly one page", () => {
      const { auditLog } = setup();
      for (let i = 0; i < AUDIT_LOG_PAGE_SIZE; i += 1) auditLog.record(signedOut("m"));
      const page = auditLog.list({});
      expect(page.entries).toHaveLength(AUDIT_LOG_PAGE_SIZE);
      expect(page.nextCursor).toBeNull();
    });

    it("loses no entry that shares a millisecond across a page edge", () => {
      const { auditLog } = setup();
      for (let i = 0; i < 7; i += 1) auditLog.record(signedOut(`m${i}`));

      const seen = new Set<string>();
      let cursor: string | undefined;
      do {
        const page = auditLog.list({}, cursor, 3);
        for (const entry of page.entries) seen.add(entry.id);
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);

      expect(seen.size).toBe(7);
    });

    it("refuses a cursor it never answered", () => {
      const { auditLog } = setup();
      const wrong = [
        "garbled!!",
        "",
        Buffer.from("not json").toString("base64url"),
        Buffer.from(JSON.stringify({ at: 1 })).toString("base64url"),
        Buffer.from(JSON.stringify(["x", "id"])).toString("base64url"),
        Buffer.from(JSON.stringify([1.5, "id"])).toString("base64url"),
        Buffer.from(JSON.stringify([1, 2])).toString("base64url"),
      ];
      for (const cursor of wrong) {
        expect(() => auditLog.list({}, cursor), cursor).toThrow(InvalidAuditCursorError);
      }
    });
  });

  describe("purgeOlderThan", () => {
    it("deletes only entries older than the days, answering how many", () => {
      const { auditLog, clock } = setup();
      auditLog.record(signedOut("old")); // 40 days ago
      clock.advance({ days: 20 });
      auditLog.record(signedOut("edge")); // 20 days ago
      clock.advance({ days: 19 });
      auditLog.record(signedOut("recent")); // 1 day ago
      clock.advance({ days: 1 });

      expect(auditLog.purgeOlderThan(30)).toBe(1);

      expect(auditLog.list({}).entries.map((entry) => entry.targetMemberId)).toEqual([
        "recent",
        "edge",
      ]);
      expect(auditLog.purgeOlderThan(30)).toBe(0);
    });

    it("keeps an entry exactly at the cutoff", () => {
      const { auditLog, clock } = setup();
      auditLog.record(signedOut("m"));
      clock.advance({ days: 30 });
      expect(auditLog.purgeOlderThan(30)).toBe(0);
      clock.advance({ ms: 1 });
      expect(auditLog.purgeOlderThan(30)).toBe(1);
    });
  });
});

/** A log whose purge is the given function. */
function logPurging(purge: (days: number) => number): AuditLog {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a fake of the one method used.
  return { purgeOlderThan: purge } as AuditLog;
}

describe("AuditRetention", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("purges at start and then every hour, reading the retention each time", () => {
    vi.useFakeTimers();
    const purgeOlderThan = vi.fn<(days: number) => number>().mockReturnValue(0);
    let days = 90;
    const retention = new AuditRetention({
      auditLog: logPurging(purgeOlderThan),
      retentionDays: () => days,
      logger: silentLogger,
    });

    retention.start();
    expect(purgeOlderThan).toHaveBeenCalledTimes(1);
    expect(purgeOlderThan).toHaveBeenLastCalledWith(90);

    days = 30;
    vi.advanceTimersByTime(60 * 60 * 1000 - 1);
    expect(purgeOlderThan).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(purgeOlderThan).toHaveBeenCalledTimes(2);
    expect(purgeOlderThan).toHaveBeenLastCalledWith(30);
    retention.stop();
  });

  it("stops purging after stop", () => {
    vi.useFakeTimers();
    const purgeOlderThan = vi.fn<(days: number) => number>().mockReturnValue(0);
    const retention = new AuditRetention({
      auditLog: logPurging(purgeOlderThan),
      retentionDays: () => 365,
      logger: silentLogger,
    });
    retention.start();
    retention.stop();
    vi.advanceTimersByTime(5 * 60 * 60 * 1000);
    expect(purgeOlderThan).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("purges for real, deleting the entries past the retention", () => {
    const { auditLog, clock } = setup();
    auditLog.record(signedOut("old"));
    clock.advance({ days: 100 });
    auditLog.record(signedOut("new"));
    const retention = new AuditRetention({
      auditLog,
      retentionDays: () => 90,
      logger: silentLogger,
    });

    retention.purge();

    expect(auditLog.list({}).entries.map((entry) => entry.targetMemberId)).toEqual(["new"]);
  });

  it("logs a count of deleted entries, and a failure without throwing", () => {
    const info = vi.spyOn(silentLogger, "info");
    const error = vi.spyOn(silentLogger, "error");
    const purgeOlderThan = vi
      .fn<(days: number) => number>()
      .mockReturnValueOnce(3)
      .mockImplementationOnce(() => {
        throw new Error("disk");
      });
    const retention = new AuditRetention({
      auditLog: logPurging(purgeOlderThan),
      retentionDays: () => 365,
      logger: silentLogger,
    });

    retention.purge();
    expect(info).toHaveBeenCalledWith({ deleted: 3 }, expect.any(String));
    expect(() => {
      retention.purge();
    }).not.toThrow();
    expect(error).toHaveBeenCalledTimes(1);
  });
});
