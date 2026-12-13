import { randomUUID } from "node:crypto";
import {
  AUDIT_LOG_PAGE_SIZE,
  auditEntrySchema,
  auditEventSchemas,
  type AuditEntry,
} from "@nothomealone/contracts";
import { and, desc, eq, gte, inArray, lt, or, type SQL } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { auditLog } from "../database/schema.ts";
import type { AuditLogFilter, AuditLogPage, NewAuditEntry } from "./audit-entry.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Thrown for a cursor this log never answered, so a client can't page from a made-up place. */
export class InvalidAuditCursorError extends Error {
  override readonly name = "InvalidAuditCursorError";
}

export interface AuditLogDependencies {
  readonly db: Db;
  /** The instance's family, whose log this is. */
  readonly familyId: string;
  readonly clock: Clock;
}

type AuditLogRow = typeof auditLog.$inferSelect;

/**
 * The family's security audit log (docs/accounts-and-access/decisions/0015-audit-log.md). It
 * refuses an entry whose details don't match its type's schema, so no field the contracts don't
 * declare, such as a secret, is ever stored.
 */
export class AuditLog {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;

  constructor(dependencies: AuditLogDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
  }

  /** Records one event now; inside a transaction, it is part of it. */
  record(entry: NewAuditEntry): void {
    const details: unknown = auditEventSchemas[entry.type].parse(entry.details);
    this.#db
      .insert(auditLog)
      .values({
        id: randomUUID(),
        familyId: this.#familyId,
        at: this.#clock.now(),
        type: entry.type,
        actorKind: entry.actor.kind,
        actorMemberId: entry.actor.kind === "member" ? entry.actor.memberId : null,
        targetMemberId: entry.targetMemberId,
        outcome: entry.outcome,
        ip: entry.origin.ip,
        userAgent: entry.origin.userAgent,
        details: JSON.stringify(details),
      })
      .run();
  }

  /** One page of the entries the filter matches, newest first, from `cursor` or the newest. */
  list(filter: AuditLogFilter, cursor?: string, pageSize = AUDIT_LOG_PAGE_SIZE): AuditLogPage {
    const conditions = [eq(auditLog.familyId, this.#familyId), ...filterConditions(filter)];
    if (cursor !== undefined) conditions.push(olderThan(decodeCursor(cursor)));
    const rows = this.#db
      .select()
      .from(auditLog)
      .where(and(...conditions))
      .orderBy(desc(auditLog.at), desc(auditLog.id))
      .limit(pageSize + 1)
      .all();
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return {
      entries: page.map(entryOf),
      nextCursor: rows.length > pageSize && last !== undefined ? encodeCursor(last) : null,
    };
  }

  /** Deletes the entries older than `days`; answers how many. */
  purgeOlderThan(days: number): number {
    const cutoff = new Date(this.#clock.now().getTime() - days * DAY_MS);
    return this.#db
      .delete(auditLog)
      .where(and(eq(auditLog.familyId, this.#familyId), lt(auditLog.at, cutoff)))
      .run().changes;
  }
}

function filterConditions(filter: AuditLogFilter): SQL[] {
  const conditions: SQL[] = [];
  if (filter.types !== undefined) conditions.push(inArray(auditLog.type, [...filter.types]));
  if (filter.memberId !== undefined) {
    const either = or(
      eq(auditLog.actorMemberId, filter.memberId),
      eq(auditLog.targetMemberId, filter.memberId),
    );
    if (either !== undefined) conditions.push(either);
  }
  if (filter.targetMemberId !== undefined) {
    conditions.push(eq(auditLog.targetMemberId, filter.targetMemberId));
  }
  if (filter.outcome !== undefined) conditions.push(eq(auditLog.outcome, filter.outcome));
  if (filter.from !== undefined) conditions.push(gte(auditLog.at, filter.from));
  if (filter.to !== undefined) conditions.push(lt(auditLog.at, filter.to));
  return conditions;
}

interface CursorPosition {
  readonly at: number;
  readonly id: string;
}

function olderThan(position: CursorPosition): SQL {
  const at = new Date(position.at);
  const older = or(lt(auditLog.at, at), and(eq(auditLog.at, at), lt(auditLog.id, position.id)));
  if (older === undefined) throw new Error("A cursor condition came out empty");
  return older;
}

function encodeCursor(row: AuditLogRow): string {
  return Buffer.from(JSON.stringify([row.at.getTime(), row.id])).toString("base64url");
}

function decodeCursor(cursor: string): CursorPosition {
  try {
    const decoded: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(decoded) && decoded.length === 2) {
      const [at, id]: unknown[] = decoded;
      if (typeof at === "number" && Number.isSafeInteger(at) && typeof id === "string") {
        return { at, id };
      }
    }
  } catch {
    // Not base64url JSON: as invalid as any other made-up cursor.
  }
  throw new InvalidAuditCursorError("The cursor is not one this log answered");
}

/** A stored row as the API answers it, parsed again so a row no schema knows fails loudly. */
function entryOf(row: AuditLogRow): AuditEntry {
  const details: unknown = JSON.parse(row.details);
  return auditEntrySchema.parse({
    id: row.id,
    at: row.at.toISOString(),
    actor: { kind: row.actorKind, memberId: row.actorMemberId },
    targetMemberId: row.targetMemberId,
    outcome: row.outcome,
    ip: row.ip,
    userAgent: row.userAgent,
    type: row.type,
    details,
  });
}
