import { InvalidMemberDetails } from "./errors.ts";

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
  readonly createdAt: Date;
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
  details: Omit<Member, "username" | "displayName"> & {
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
  };
}

/** Who adds a member directly. */
export interface MemberAdder {
  readonly role: Role;
  readonly isAdmin: boolean;
}

/**
 * docs/accounts-and-access/spec.md, Roles and permissions: an admin adds a Parent or a Child, a
 * Parent only a Child, a Child no one.
 */
export function mayAdd(adder: MemberAdder, role: Role): boolean {
  if (adder.role !== "parent") return false;
  return adder.isAdmin || role === "child";
}
