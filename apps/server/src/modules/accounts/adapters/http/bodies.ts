import type {
  CreatedInvitation as CreatedInvitationBody,
  Invitation as InvitationBody,
  Member as MemberBody,
  Profile,
  SignedInSession,
  SsoLink as SsoLinkBody,
} from "@nothomealone/contracts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import type { Caller } from "../../../../platform/http/caller.ts";
import type { PendingEmailStatus } from "../../application/email-confirmations.ts";
import type { CreatedInvitation } from "../../application/invitation-emailing.ts";
import type { Invitation } from "../../domain/invitation.ts";
import type { FamilyDetails } from "../../ports/family-profile.ts";
import { memberState, type Member } from "../../domain/member.ts";
import type { AdminEnrolmentDue, SignInMethodCount } from "../../domain/sign-in-methods.ts";
import type { SsoLinkView } from "../../domain/sso.ts";

/** The caller of a route whose access needs one; the guard has checked that already. */
export function signedInCaller(context: RequestContext): Caller {
  if (context.caller === null) throw new Error("A signed-in route ran without a caller");
  return context.caller;
}

/** Answers a member's signed-in session, with the family's details. */
export type SessionAnswer = (
  member: Member,
  session: { readonly sharedDevice: boolean; readonly recentSignInUntil: Date },
) => SignedInSession;

/**
 * @param adminEnrolmentDue - why the member, marked admin, acts as a Parent for now: no second
 *   factor, or no recovery codes yet; null when neither.
 */
export function signedInSession(
  member: Member,
  session: { readonly sharedDevice: boolean; readonly recentSignInUntil: Date },
  family: FamilyDetails,
  adminEnrolmentDue: AdminEnrolmentDue | null,
): SignedInSession {
  return {
    signedIn: true,
    member: {
      id: member.id,
      username: member.username,
      displayName: member.displayName,
      role: member.role,
      isAdmin: member.isAdmin,
      language: member.language,
      colour: member.colour,
      customColour: member.customColour,
      avatarUrl: avatarUrlOf(member),
      passwordChangeRequired: member.passwordChangeRequired,
      secondFactorEnrolmentRequired: adminEnrolmentDue !== null,
      recoveryCodesRequired: adminEnrolmentDue === "save-recovery-codes",
    },
    sharedDevice: session.sharedDevice,
    recentSignInUntil: session.recentSignInUntil.toISOString(),
    family: { name: family.name, timeZone: family.timeZone },
  };
}

export function memberBody(member: Member, signInMethods: SignInMethodCount): MemberBody {
  return {
    id: member.id,
    username: member.username,
    displayName: member.displayName,
    role: member.role,
    isAdmin: member.isAdmin,
    state: memberState(member, signInMethods),
    colour: member.colour,
    customColour: member.customColour,
    avatarUrl: avatarUrlOf(member),
    birthday: member.birthday === null ? null : { ...member.birthday },
  };
}

/** Where the member's email stands: the one waiting for its link, and whether a link can be sent. */
export interface ProfileEmailStatus {
  readonly pendingEmail: PendingEmailStatus | null;
  readonly confirmationAvailable: boolean;
}

/** The whole profile, which only the member and whoever manages them see. */
export function profileBody(
  member: Member,
  signInMethods: SignInMethodCount,
  email: ProfileEmailStatus,
): Profile {
  return {
    ...memberBody(member, signInMethods),
    email: member.email,
    pendingEmail:
      email.pendingEmail === null
        ? null
        : {
            address: email.pendingEmail.address,
            linkExpiresAt: email.pendingEmail.linkExpiresAt?.toISOString() ?? null,
          },
    emailConfirmationAvailable: email.confirmationAvailable,
    language: member.language,
    timeZone: member.timeZone,
  };
}

/** Where the avatar photo downloads: the files route, which any member of the family may read. */
function avatarUrlOf(member: Member): string | null {
  return member.avatarFileId === null ? null : `/api/v1/files/${member.avatarFileId}`;
}

export function invitationBody(invitation: Invitation): InvitationBody {
  return {
    id: invitation.id,
    role: invitation.role,
    createdBy: invitation.createdBy,
    createdAt: invitation.createdAt.toISOString(),
    expiresAt: invitation.expiresAt.toISOString(),
    email: invitation.email,
    language: invitation.language,
    emailedAt: invitation.emailedAt?.toISOString() ?? null,
  };
}

/** A new or renewed invitation, its link, and how sending its email went. */
export function createdInvitationBody(created: CreatedInvitation): CreatedInvitationBody {
  return {
    invitation: invitationBody(created.invitation),
    url: created.url,
    email: created.email,
  };
}

/** A linked SSO sign-in, with the email the provider showed for display; never its subject. */
export function ssoLinkBody(view: SsoLinkView): SsoLinkBody {
  return {
    id: view.link.id,
    providerId: view.link.providerId,
    providerKind: view.providerKind,
    providerName: view.providerName,
    providerEnabled: view.providerEnabled,
    email: view.link.email,
    emailVerified: view.link.emailVerified,
    createdAt: view.link.createdAt.toISOString(),
    lastUsedAt: view.link.lastUsedAt?.toISOString() ?? null,
  };
}
