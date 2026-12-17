import {
  invitationsRoutes,
  memberManagementRoutes,
  type SignedInSession,
} from "@nothomealone/contracts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { AcceptInvitation } from "../../application/accept-invitation.ts";
import type { CreateInvitation } from "../../application/create-invitation.ts";
import type { EndMemberSessions } from "../../application/end-member-sessions.ts";
import type { InspectInvitation } from "../../application/inspect-invitation.ts";
import type { IssueMemberSetupLink } from "../../application/issue-member-setup-link.ts";
import type { ListInvitations } from "../../application/list-invitations.ts";
import type { LeaveFamily, RemoveMember } from "../../application/remove-member.ts";
import type { ReplaceOneTimePassword } from "../../application/replace-one-time-password.ts";
import type { RevokeInvitation } from "../../application/revoke-invitation.ts";
import type { SendInvitationEmail } from "../../application/send-invitation-email.ts";
import type { SignedIn } from "../../application/session-starter.ts";
import type { SignInMethodCounter } from "../../application/sign-in-method-count.ts";
import type { Member } from "../../domain/member.ts";
import type { SetAdmin } from "../../application/set-admin.ts";
import type { SetMemberDisabled } from "../../application/set-member-disabled.ts";
import type { SetOneTimePassword } from "../../application/set-one-time-password.ts";
import {
  createdInvitationBody,
  invitationBody,
  memberBody,
  signedInCaller,
  type SessionAnswer,
} from "./bodies.ts";
import { takeWebauthnChallenge } from "./passkeys-handlers.ts";
import { answeringProblems } from "./problems.ts";

/** Invitations, and managing another member (docs/accounts-and-access/spec.md#joining). */
export interface MembersServices {
  readonly createInvitation: CreateInvitation;
  readonly listInvitations: ListInvitations;
  readonly revokeInvitation: RevokeInvitation;
  readonly sendInvitationEmail: SendInvitationEmail;
  readonly inspectInvitation: InspectInvitation;
  readonly acceptInvitation: AcceptInvitation;
  readonly issueMemberSetupLink: IssueMemberSetupLink;
  readonly setOneTimePassword: SetOneTimePassword;
  readonly replaceOneTimePassword: ReplaceOneTimePassword;
  readonly setAdmin: SetAdmin;
  readonly setMemberDisabled: SetMemberDisabled;
  readonly endMemberSessions: EndMemberSessions;
  readonly removeMember: RemoveMember;
  readonly leaveFamily: LeaveFamily;
  readonly signInMethods: SignInMethodCounter;
}

/** What the accounts handlers share with these. */
export interface MembersHandlerTools {
  /** Counts a use of a set-up link or an invitation against the per-address limit. */
  readonly usingSetupLink: (context: RequestContext) => void;
  /** Ends the session the browser had before, sets the new one's cookie, and answers it. */
  readonly startSession: (context: RequestContext, signedIn: SignedIn) => SignedInSession;
  /** Answers a member's signed-in session, with the family's details. */
  readonly sessionAnswer: SessionAnswer;
  /** The family's name, which invitation pages show. */
  readonly familyName: () => string | null;
}

export function createMembersHandlers(
  services: MembersServices,
  tools: MembersHandlerTools,
): RouteHandlers {
  const { usingSetupLink, startSession, sessionAnswer, familyName } = tools;
  const bodyOf = (member: Member) => memberBody(member, services.signInMethods.countFor(member));

  return {
    ...handle(invitationsRoutes.createInvitation, ({ body }, context) =>
      answeringProblems(async () => {
        const created = await services.createInvitation.execute(
          signedInCaller(context),
          body,
          auditOriginOf(context),
        );
        return { status: 201, body: createdInvitationBody(created) };
      }),
    ),

    ...handle(invitationsRoutes.sendInvitationEmail, ({ params }, context) =>
      answeringProblems(async () => {
        const sent = await services.sendInvitationEmail.execute(
          signedInCaller(context),
          params.invitationId,
          auditOriginOf(context),
        );
        return { status: 200, body: createdInvitationBody(sent) };
      }),
    ),

    ...handle(invitationsRoutes.listInvitations, (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          invitations: services.listInvitations
            .execute(signedInCaller(context))
            .map(invitationBody),
        },
      })),
    ),

    ...handle(invitationsRoutes.revokeInvitation, ({ params }, context) =>
      answeringProblems(() => {
        services.revokeInvitation.execute(
          signedInCaller(context),
          params.invitationId,
          auditOriginOf(context),
        );
        return { status: 204 };
      }),
    ),

    ...handle(invitationsRoutes.inspectInvitation, ({ body }, context) =>
      answeringProblems(() => {
        usingSetupLink(context);
        const invitation = services.inspectInvitation.execute(context.familyId, body.token);
        return { status: 200, body: { role: invitation.role, familyName: familyName() } };
      }),
    ),

    ...handle(invitationsRoutes.acceptInvitation, ({ body }, context) =>
      answeringProblems(async () => {
        usingSetupLink(context);
        const signedIn = await services.acceptInvitation.execute(
          context.familyId,
          { ...body, webauthnChallengeId: takeWebauthnChallenge(context) },
          auditOriginOf(context),
        );
        return { status: 200, body: startSession(context, signedIn) };
      }),
    ),

    ...handle(memberManagementRoutes.issueMemberSetupLink, ({ params }, context) =>
      answeringProblems(() => {
        const link = services.issueMemberSetupLink.execute(
          signedInCaller(context),
          params.memberId,
          auditOriginOf(context),
        );
        return { status: 201, body: { url: link.url, expiresAt: link.expiresAt.toISOString() } };
      }),
    ),

    ...handle(memberManagementRoutes.setOneTimePassword, ({ params, body }, context) =>
      answeringProblems(async () => {
        await services.setOneTimePassword.execute(
          signedInCaller(context),
          params.memberId,
          body.password,
          auditOriginOf(context),
        );
        return { status: 204 };
      }),
    ),

    ...handle(memberManagementRoutes.setMemberAdmin, ({ params, body }, context) =>
      answeringProblems(() => {
        const member = services.setAdmin.execute(
          signedInCaller(context),
          params.memberId,
          body.isAdmin,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(memberManagementRoutes.setMemberDisabled, ({ params, body }, context) =>
      answeringProblems(() => {
        const member = services.setMemberDisabled.execute(
          signedInCaller(context),
          params.memberId,
          body.disabled,
          auditOriginOf(context),
        );
        return { status: 200, body: bodyOf(member) };
      }),
    ),

    ...handle(memberManagementRoutes.endMemberSessions, ({ params }, context) =>
      answeringProblems(() => {
        const count = services.endMemberSessions.execute(
          signedInCaller(context),
          params.memberId,
          auditOriginOf(context),
        );
        return { status: 200, body: { count } };
      }),
    ),

    ...handle(memberManagementRoutes.removeMember, ({ params }, context) =>
      answeringProblems(async () => {
        await services.removeMember.execute(
          signedInCaller(context),
          params.memberId,
          auditOriginOf(context),
        );
        return { status: 204 };
      }),
    ),

    ...handle(memberManagementRoutes.deleteOwnAccount, (_input, context) =>
      answeringProblems(async () => {
        await services.leaveFamily.execute(signedInCaller(context), auditOriginOf(context));
        context.sessionCookie.clear();
        return { status: 204 };
      }),
    ),

    ...handle(memberManagementRoutes.replaceOneTimePassword, ({ body }, context) =>
      answeringProblems(async () => {
        const caller = signedInCaller(context);
        const member = await services.replaceOneTimePassword.execute(
          caller,
          body.password,
          auditOriginOf(context),
        );
        return { status: 200, body: sessionAnswer(member, caller) };
      }),
    ),
  };
}
