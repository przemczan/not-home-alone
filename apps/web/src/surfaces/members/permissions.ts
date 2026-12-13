import type { Member, SignedInMember } from "@nothomealone/contracts";

/*
 * The server's own rules (apps/server/src/modules/accounts/domain/member.ts), so a page offers only
 * what the server would allow. The server still checks every call.
 */

/**
 * A Parent manages a Child, an admin anyone else; never themselves, whose own account stays on the
 * Account pages. Covers the set-up link, the one-time password, disabling and ending sessions.
 */
export function mayManage(viewer: SignedInMember, member: Member): boolean {
  if (viewer.role !== "parent" || viewer.id === member.id) return false;
  return member.role === "child" || viewer.isAdmin;
}

/** An admin marks or unmarks a Parent as admin, themselves too. */
export function mayMarkAdmin(viewer: SignedInMember, member: Member): boolean {
  return viewer.role === "parent" && viewer.isAdmin && member.role === "parent";
}

/** Only an admin invites. */
export function mayInvite(viewer: SignedInMember): boolean {
  return viewer.role === "parent" && viewer.isAdmin;
}
