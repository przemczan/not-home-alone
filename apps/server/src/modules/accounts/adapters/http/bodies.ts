import type {
  Invitation as InvitationBody,
  Member as MemberBody,
  SignedInSession,
} from "@nothomealone/contracts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import type { Caller } from "../../../../platform/http/caller.ts";
import type { Invitation } from "../../domain/invitation.ts";
import { memberState, type Member } from "../../domain/member.ts";

/** The caller of a route whose access needs one; the guard has checked that already. */
export function signedInCaller(context: RequestContext): Caller {
  if (context.caller === null) throw new Error("A signed-in route ran without a caller");
  return context.caller;
}

export function signedInSession(
  member: Member,
  session: { readonly sharedDevice: boolean; readonly recentSignInUntil: Date },
): SignedInSession {
  return {
    signedIn: true,
    member: {
      id: member.id,
      username: member.username,
      displayName: member.displayName,
      role: member.role,
      isAdmin: member.isAdmin,
      passwordChangeRequired: member.passwordChangeRequired,
    },
    sharedDevice: session.sharedDevice,
    recentSignInUntil: session.recentSignInUntil.toISOString(),
  };
}

export function memberBody(member: Member): MemberBody {
  return {
    id: member.id,
    username: member.username,
    displayName: member.displayName,
    role: member.role,
    isAdmin: member.isAdmin,
    state: memberState(member),
  };
}

export function invitationBody(invitation: Invitation): InvitationBody {
  return {
    id: invitation.id,
    role: invitation.role,
    createdBy: invitation.createdBy,
    createdAt: invitation.createdAt.toISOString(),
    expiresAt: invitation.expiresAt.toISOString(),
  };
}
