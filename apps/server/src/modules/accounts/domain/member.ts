import type { Language } from "@nothomealone/translations";
import { InvalidMemberDetails } from "./errors.ts";
import type { Birthday, MemberColour } from "./profile.ts";
import type { SignInMethodCount } from "./sign-in-methods.ts";

/** docs/accounts-and-access/decisions/0009-roles.md: two fixed roles. */
export const roles = ["parent", "child"] as const;
export type Role = (typeof roles)[number];

export interface Member {
  readonly id: string;
  readonly familyId: string;
  /** Lowercase, unique across the instance. */
  readonly username: string;
  readonly displayName: string;
  readonly role: Role;
  /** docs/accounts-and-access/decisions/0010-several-admins.md: a mark only a Parent may hold. */
  readonly isAdmin: boolean;
  /** An argon2id PHC string; null until the member sets a password through their set-up link. */
  readonly passwordHash: string | null;
  /**
   * The member signed in with a one-time password a Parent or an admin set, and must set their own
   * before anything else (docs/accounts-and-access/decisions/0006-members-without-email.md).
   */
  readonly passwordChangeRequired: boolean;
  /** When a Parent or an admin disabled the member; null while they may sign in. */
  readonly disabledAt: Date | null;
  readonly createdAt: Date;
  /** Trimmed and lowercase, unique across the instance; only the member sets it. */
  readonly email: string | null;
  /** The member's language; null follows the instance's default language. */
  readonly language: Language | null;
  readonly colour: MemberColour;
  readonly birthday: Birthday | null;
  /** The stored file of the member's avatar photo; null shows their initials in their colour. */
  readonly avatarFileId: string | null;
}

/** Whether the member can sign in, as the family sees it. */
export type MemberState = "active" | "setup-pending" | "disabled";

/** Set-up pending until they have a way of signing in: a password or any other method. */
export function memberState(member: Member, signInMethods: SignInMethodCount): MemberState {
  if (member.disabledAt !== null) return "disabled";
  return signInMethods.password || signInMethods.others > 0 ? "active" : "setup-pending";
}

const USERNAME = /^[a-z0-9._-]{3,32}$/;
const DISPLAY_NAME_MAX_LENGTH = 60;

/** A username as stored: 3–32 of `a-z 0-9 . _ -`, in lowercase. */
export function normalizeUsername(input: string): string {
  const username = input.trim().toLowerCase();
  if (!USERNAME.test(username)) {
    throw new InvalidMemberDetails(
      "A username has 3–32 letters, digits, dots, underscores or hyphens.",
    );
  }
  return username;
}

/** A display name as stored: 1–60 characters, trimmed. */
export function normalizeDisplayName(input: string): string {
  const displayName = input.trim();
  if (displayName.length === 0 || displayName.length > DISPLAY_NAME_MAX_LENGTH) {
    throw new InvalidMemberDetails("A display name has 1–60 characters.");
  }
  return displayName;
}

/** A new member, checked against the rules every member keeps. */
export function newMember(
  details: Omit<
    Member,
    | "username"
    | "displayName"
    | "passwordChangeRequired"
    | "disabledAt"
    | "email"
    | "language"
    | "birthday"
    | "avatarFileId"
  > & {
    readonly username: string;
    readonly displayName: string;
  },
): Member {
  if (details.isAdmin && details.role !== "parent") {
    throw new InvalidMemberDetails("Only a Parent may be an admin.");
  }
  return {
    ...details,
    username: normalizeUsername(details.username),
    displayName: normalizeDisplayName(details.displayName),
    passwordChangeRequired: false,
    disabledAt: null,
    email: null,
    language: null,
    birthday: null,
    avatarFileId: null,
  };
}

/** Who adds a member directly. */
export interface MemberAdder {
  readonly role: Role;
  readonly isAdmin: boolean;
}

/** A signed-in member acting on another. */
export interface MemberManager extends MemberAdder {
  readonly memberId: string;
}

/** The member acted on. */
export interface ManagedMember {
  readonly id: string;
  readonly role: Role;
}

/**
 * docs/accounts-and-access/spec.md, Roles and permissions: an admin adds a Parent or a Child, a
 * Parent only a Child, a Child no one.
 */
export function mayAdd(adder: MemberAdder, role: Role): boolean {
  if (adder.role !== "parent") return false;
  return adder.isAdmin || role === "child";
}

/**
 * docs/accounts-and-access/decisions/0012-parent-manages-child.md: a Parent manages a Child, an
 * admin anyone else; never themselves, whose own account stays on the Account pages. Guards the
 * set-up link, the one-time password, disabling and enabling, and ending sessions.
 */
export function mayManage(actor: MemberManager, target: ManagedMember): boolean {
  if (actor.role !== "parent" || actor.memberId === target.id) return false;
  return target.role === "child" || actor.isAdmin;
}

/** docs/accounts-and-access/decisions/0010-several-admins.md: an admin marks or unmarks a Parent. */
export function mayMarkAdmin(actor: MemberManager, target: ManagedMember): boolean {
  return actor.role === "parent" && actor.isAdmin && target.role === "parent";
}

/** docs/accounts-and-access/decisions/0004-joining.md: only an admin invites. */
export function mayInvite(actor: MemberAdder): boolean {
  return actor.role === "parent" && actor.isAdmin;
}
