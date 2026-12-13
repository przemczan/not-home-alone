import type { AuditEntry, AuditEventType } from "@nothomealone/contracts";
import { AuditLog } from "../../src/platform/audit/audit-log.ts";
import { systemClock } from "../../src/platform/clock.ts";
import type { TestApp } from "../../src/test-support/test-app.ts";

/** A `User-Agent` tests send, so an entry's user agent can be told from the default one. */
export const TEST_USER_AGENT = "NotHomeAlone-Test/1.0 (audit)";

/**
 * Every entry of the test app's audit log, in the order they were recorded (a fake clock that
 * stands still gives many the same time), as the API answers them; only one type's when given.
 */
export function auditEntries(
  testApp: Pick<TestApp, "database" | "familyId">,
  type?: AuditEventType,
): AuditEntry[] {
  const log = new AuditLog({
    db: testApp.database.db,
    familyId: testApp.familyId,
    clock: systemClock,
  });
  const { entries } = log.list(type === undefined ? {} : { types: [type] }, undefined, 100_000);
  const order = new Map(
    testApp.database.sqlite
      .prepare<[], { id: string }>("SELECT id FROM audit_log ORDER BY rowid")
      .all()
      .map((row, index) => [row.id, index]),
  );
  return entries.toSorted((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/** The last entry recorded, of one type when given; throws when there is none. */
export function lastAuditEntry(
  testApp: Pick<TestApp, "database" | "familyId">,
  type?: AuditEventType,
): AuditEntry {
  const entry = auditEntries(testApp, type).at(-1);
  if (entry === undefined) throw new Error(`No ${type ?? "audit"} entry was recorded`);
  return entry;
}

/** Every row of the `audit_log` table, raw. */
export function auditRows(testApp: Pick<TestApp, "database">): Record<string, unknown>[] {
  return testApp.database.sqlite
    .prepare<[], Record<string, unknown>>("SELECT * FROM audit_log")
    .all();
}
