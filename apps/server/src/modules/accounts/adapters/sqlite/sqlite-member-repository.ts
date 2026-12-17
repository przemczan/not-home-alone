import { and, asc, count, eq, isNull } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { EmailTaken, UsernameTaken } from "../../domain/errors.ts";
import type { Member } from "../../domain/member.ts";
import type { Birthday, MemberColour } from "../../domain/profile.ts";
import type { MemberRepository, ProfileUpdate } from "../../ports/member-repository.ts";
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
      .where(and(inFamily(familyId), eq(members.id, memberId)))
      .get();
    return row === undefined ? undefined : toMember(row);
  }

  findByUsername(familyId: string, username: string): Member | undefined {
    const row = this.#db
      .select()
      .from(members)
      .where(and(inFamily(familyId), eq(members.username, username)))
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
      .where(and(inFamily(familyId), eq(members.isAdmin, true), isNull(members.disabledAt)))
      .get();
    return row?.admins ?? 0;
  }

  add(member: Member): void {
    const { birthday, ...rest } = member;
    try {
      this.#db
        .insert(members)
        .values({ ...rest, ...birthdayColumns(birthday) })
        .run();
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

  clearPassword(familyId: string, memberId: string): void {
    this.#update(familyId, memberId, { passwordHash: null, passwordChangeRequired: false });
  }

  setAdmin(familyId: string, memberId: string, isAdmin: boolean): void {
    this.#update(familyId, memberId, { isAdmin });
  }

  findWebauthnUserId(familyId: string, memberId: string): Buffer | null {
    const row = this.#db
      .select({ webauthnUserId: members.webauthnUserId })
      .from(members)
      .where(and(eq(members.familyId, familyId), eq(members.id, memberId)))
      .get();
    return row?.webauthnUserId ?? null;
  }

  setWebauthnUserId(familyId: string, memberId: string, webauthnUserId: Buffer): void {
    this.#update(familyId, memberId, { webauthnUserId });
  }

  setDisabled(familyId: string, memberId: string, disabledAt: Date | null): void {
    this.#update(familyId, memberId, { disabledAt });
  }

  colours(familyId: string): MemberColour[] {
    return this.#db
      .select({ colour: members.colour })
      .from(members)
      .where(eq(members.familyId, familyId))
      .all()
      .map((row) => row.colour);
  }

  isAvatar(familyId: string, fileId: string): boolean {
    const row = this.#db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.familyId, familyId), eq(members.avatarFileId, fileId)))
      .limit(1)
      .get();
    return row !== undefined;
  }

  updateProfile(familyId: string, memberId: string, update: ProfileUpdate): void {
    const { birthday, ...rest } = update;
    const values = birthday === undefined ? rest : { ...rest, ...birthdayColumns(birthday) };
    if (Object.keys(values).length === 0) return;
    try {
      this.#update(familyId, memberId, values);
    } catch (error) {
      if (isUniqueViolationOf(error, "members.username")) throw new UsernameTaken();
      throw error;
    }
  }

  setPendingEmail(familyId: string, memberId: string, email: string | null): void {
    this.#update(familyId, memberId, { pendingEmail: email });
  }

  confirmEmail(familyId: string, memberId: string, email: string): void {
    try {
      this.#update(familyId, memberId, { email, pendingEmail: null });
    } catch (error) {
      if (isUniqueViolationOf(error, "members.email")) throw new EmailTaken();
      throw error;
    }
  }

  confirmedEmailInUse(email: string): boolean {
    const row = this.#db
      .select({ id: members.id })
      .from(members)
      .where(eq(members.email, email))
      .limit(1)
      .get();
    return row !== undefined;
  }

  clearEmail(familyId: string, memberId: string): void {
    this.#update(familyId, memberId, { email: null, pendingEmail: null });
  }

  setAvatarFileId(familyId: string, memberId: string, fileId: string | null): void {
    this.#update(familyId, memberId, { avatarFileId: fileId });
  }

  markRemoved(familyId: string, memberId: string, username: string, removedAt: Date): void {
    this.#update(familyId, memberId, {
      username,
      isAdmin: false,
      passwordHash: null,
      passwordChangeRequired: false,
      email: null,
      pendingEmail: null,
      language: null,
      timeZone: null,
      webauthnUserId: null,
      ...birthdayColumns(null),
      avatarFileId: null,
      removedAt,
    });
  }

  #update(familyId: string, memberId: string, values: Partial<typeof members.$inferInsert>): void {
    this.#db
      .update(members)
      .set(values)
      .where(and(eq(members.familyId, familyId), eq(members.id, memberId)))
      .run();
  }
}

/** The family's members who haven't been removed. */
function inFamily(familyId: string) {
  return and(eq(members.familyId, familyId), isNull(members.removedAt));
}

function toMember(row: MemberRow): Member {
  // The WebAuthn user handle is read only where a passkey ceremony needs it.
  const { birthdayDay, birthdayMonth, birthdayYear, webauthnUserId: _handle, ...rest } = row;
  return { ...rest, birthday: toBirthday(birthdayDay, birthdayMonth, birthdayYear) };
}

/** The birthday the columns hold; the table's CHECKs keep a day and month together. */
function toBirthday(
  day: number | null,
  month: number | null,
  year: number | null,
): Birthday | null {
  if (day === null || month === null) return null;
  return year === null ? { day, month } : { day, month, year };
}

function birthdayColumns(
  birthday: Birthday | null,
): Pick<typeof members.$inferInsert, "birthdayDay" | "birthdayMonth" | "birthdayYear"> {
  return {
    birthdayDay: birthday?.day ?? null,
    birthdayMonth: birthday?.month ?? null,
    birthdayYear: birthday?.year ?? null,
  };
}

/** better-sqlite3's error for a UNIQUE constraint, whose message names the column. */
export function isUniqueViolationOf(error: unknown, column: string): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "SQLITE_CONSTRAINT_UNIQUE" &&
    error.message.includes(column)
  );
}
