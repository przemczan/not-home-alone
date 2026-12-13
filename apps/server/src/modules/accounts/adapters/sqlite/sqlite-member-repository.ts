import { and, asc, count, eq, isNull } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { UsernameTaken } from "../../domain/errors.ts";
import type { Member } from "../../domain/member.ts";
import type { MemberRepository } from "../../ports/member-repository.ts";
import { members } from "./schema.ts";

type MemberRow = typeof members.$inferSelect;

export class SqliteMemberRepository implements MemberRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  findById(familyId: string, memberId: string): Member | undefined {
    const row = this.#db
      .select()
      .from(members)
      .where(and(eq(members.familyId, familyId), eq(members.id, memberId)))
      .get();
    return row === undefined ? undefined : toMember(row);
  }

  findByUsername(familyId: string, username: string): Member | undefined {
    const row = this.#db
      .select()
      .from(members)
      .where(and(eq(members.familyId, familyId), eq(members.username, username)))
      .get();
    return row === undefined ? undefined : toMember(row);
  }

  list(familyId: string): Member[] {
    return this.#db
      .select()
      .from(members)
      .where(eq(members.familyId, familyId))
      .orderBy(asc(members.createdAt), asc(members.id))
      .all()
      .map(toMember);
  }

  adminExists(familyId: string): boolean {
    const row = this.#db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.familyId, familyId), eq(members.isAdmin, true)))
      .limit(1)
      .get();
    return row !== undefined;
  }

  countAdmins(familyId: string): number {
    const row = this.#db
      .select({ admins: count() })
      .from(members)
      .where(
        and(eq(members.familyId, familyId), eq(members.isAdmin, true), isNull(members.disabledAt)),
      )
      .get();
    return row?.admins ?? 0;
  }

  add(member: Member): void {
    try {
      this.#db.insert(members).values(member).run();
    } catch (error) {
      if (isUniqueViolationOf(error, "members.username")) throw new UsernameTaken();
      throw error;
    }
  }

  setPasswordHash(familyId: string, memberId: string, passwordHash: string): void {
    this.#update(familyId, memberId, { passwordHash, passwordChangeRequired: false });
  }

  setOneTimePasswordHash(familyId: string, memberId: string, passwordHash: string): void {
    this.#update(familyId, memberId, { passwordHash, passwordChangeRequired: true });
  }

  setAdmin(familyId: string, memberId: string, isAdmin: boolean): void {
    this.#update(familyId, memberId, { isAdmin });
  }

  setDisabled(familyId: string, memberId: string, disabledAt: Date | null): void {
    this.#update(familyId, memberId, { disabledAt });
  }

  #update(familyId: string, memberId: string, values: Partial<typeof members.$inferInsert>): void {
    this.#db
      .update(members)
      .set(values)
      .where(and(eq(members.familyId, familyId), eq(members.id, memberId)))
      .run();
  }
}

function toMember(row: MemberRow): Member {
  return { ...row };
}

/** better-sqlite3's error for a UNIQUE constraint, whose message names the column. */
function isUniqueViolationOf(error: unknown, column: string): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "SQLITE_CONSTRAINT_UNIQUE" &&
    error.message.includes(column)
  );
}
