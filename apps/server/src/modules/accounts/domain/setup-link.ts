const HOUR_MS = 60 * 60 * 1000;

/** docs/accounts-and-access/decisions/0005-first-admin.md: the installer's link lasts an hour. */
export const FIRST_ADMIN_LINK_LIFETIME_MS = HOUR_MS;
/** docs/accounts-and-access/decisions/0004-joining.md: a member added directly gets a day. */
export const MEMBER_LINK_LIFETIME_MS = 24 * HOUR_MS;

/**
 * What a set-up link sets up: the first admin, who picks their own username and display name, or a
 * member already added, who sets only a password.
 */
export type SetupLinkPurpose = "first-admin" | "member";

/** A one-time link to set a password; the token itself is never stored, only its SHA-256. */
export interface SetupLink {
  readonly id: string;
  readonly familyId: string;
  readonly tokenHash: Uint8Array;
  readonly purpose: SetupLinkPurpose;
  /** The member a `member` link sets up; null for `first-admin`. */
  readonly memberId: string | null;
  /** The member who made the link; null when the server command did. */
  readonly createdBy: string | null;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
}

export function isUsable(link: SetupLink, now: Date): boolean {
  return link.usedAt === null && now.getTime() < link.expiresAt.getTime();
}

/** The link as the member opens it; the token rides in the fragment, which no request carries. */
export function setupLinkUrl(publicOrigin: string, token: string): string {
  return `${publicOrigin}/setup#${token}`;
}
