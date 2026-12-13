import type { Member, SignedInMember } from "@nothomealone/contracts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";

/*
 * The server's own rules (apps/server/src/modules/accounts/domain/member.ts), so a page offers only
 * what the server would allow. The server still checks every call. An admin without a second
 * factor acts as a Parent until they add one.
 */

/**
 * A Parent manages a Child, an admin anyone else; never themselves, whose own account stays on the
 * Account pages. Covers the set-up link, the one-time password, disabling and ending sessions.
 */
export function mayManage(viewer: SignedInMember, member: Member): boolean {
  if (viewer.role !== "parent" || viewer.id === member.id) return false;
  return member.role === "child" || actsAsAdmin(viewer);
}

/**
 * The member changes their own profile; a Parent a Child's, an admin anyone's, as `mayManage`
 * says. Their email and language stay the member's own to change.
 */
export function mayManageProfile(viewer: SignedInMember, member: Member): boolean {
  return viewer.id === member.id || mayManage(viewer, member);
}

/** An admin marks or unmarks a Parent as admin, themselves too. */
export function mayMarkAdmin(viewer: SignedInMember, member: Member): boolean {
  return viewer.role === "parent" && actsAsAdmin(viewer) && member.role === "parent";
}

/** Only an admin invites. */
export function mayInvite(viewer: SignedInMember): boolean {
  return viewer.role === "parent" && actsAsAdmin(viewer);
}
