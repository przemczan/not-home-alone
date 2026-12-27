import {
  accountsRoutes,
  sessionsRoutes,
  type AccountSession,
  type SecondFactorPending,
  type SignedInSession,
} from "@nothomealone/contracts";
import type { Clock } from "../../../../platform/clock.ts";
import type { Caller, CallerResolver, ConnectionCaller } from "../../../../platform/http/caller.ts";
import { clientAddressKey, RateLimiter } from "../../../../platform/http/rate-limit.ts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { AddMember } from "../../application/add-member.ts";
import type { CompleteSetup } from "../../application/complete-setup.ts";
import type { ConfirmSignIn } from "../../application/confirm-sign-in.ts";
import type { EndAllSessions } from "../../application/end-all-sessions.ts";
import type { EndSession } from "../../application/end-session.ts";
import type { InspectSetupLink } from "../../application/inspect-setup-link.ts";
import type { ListMembers } from "../../application/list-members.ts";
import type { ListSessions, MemberSession } from "../../application/list-sessions.ts";
import type { ResolveConnection } from "../../application/connections.ts";
import type { ResolveSession } from "../../application/resolve-session.ts";
import type {
  PendingSecondFactor,
  SignInChallenges,
  VerifySecondFactor,
} from "../../application/second-factor-sign-in.ts";
import type { SessionStatus } from "../../application/session-status.ts";
import type { SignedIn } from "../../application/session-starter.ts";
import type { SignIn } from "../../application/sign-in.ts";
import type { SignOut } from "../../application/sign-out.ts";
import type {
  CheckSetupSecondFactor,
  StartSetupSecondFactor,
} from "../../application/setup-second-factor.ts";
import { SignInChallengeInvalid } from "../../domain/errors.ts";
import type { FamilyProfile } from "../../ports/family-profile.ts";
import { recentSignInUntil } from "../../domain/session.ts";
import { createAppSignInHandlers, type AppSignInServices } from "./app-sign-in-handlers.ts";
import { createAssistantsHandlers, type AssistantsServices } from "./assistants-handlers.ts";
import { memberBody, signedInCaller, signedInSession, type SessionAnswer } from "./bodies.ts";
import { createConnectionsHandlers, type ConnectionsServices } from "./connections-handlers.ts";
import {
  createMemberPermissionsHandlers,
  type MemberPermissionsServices,
} from "./member-permissions-handlers.ts";
import { createMembersHandlers, type MembersServices } from "./members-handlers.ts";
import {
  createPasskeysHandlers,
  takeWebauthnChallenge,
  type PasskeysServices,
} from "./passkeys-handlers.ts";
import { answeringProblems } from "./problems.ts";
import { createProfileHandlers, type ProfileServices } from "./profile-handlers.ts";
import {
  createSignInMethodsHandlers,
  enrolmentBody,
  type SignInMethodsServices,
} from "./sign-in-methods-handlers.ts";
import { createSsoHandlers, type SsoServices } from "./sso-handlers.ts";

const MINUTE_MS = 60 * 1000;

/**
 * docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md, per address. The sign-in limits
 * are the use cases' own, through `SignInAttempts`.
 */
const setupLinkRules = [{ limit: 20, windowMs: MINUTE_MS }];

export interface AccountsServices
  extends
    MembersServices,
    MemberPermissionsServices,
    ConnectionsServices,
    AssistantsServices,
    ProfileServices,
    SignInMethodsServices,
    PasskeysServices,
    SsoServices,
    AppSignInServices {
  readonly signIn: SignIn;
  readonly verifySecondFactor: VerifySecondFactor;
  readonly signInChallenges: SignInChallenges;
  readonly startSetupSecondFactor: StartSetupSecondFactor;
  readonly checkSetupSecondFactor: CheckSetupSecondFactor;
  readonly signOut: SignOut;
  readonly confirmSignIn: ConfirmSignIn;
  readonly listSessions: ListSessions;
  readonly endSession: EndSession;
  readonly endAllSessions: EndAllSessions;
  readonly sessionStatus: SessionStatus;
  readonly inspectSetupLink: InspectSetupLink;
  readonly completeSetup: CompleteSetup;
  readonly listMembers: ListMembers;
  readonly addMember: AddMember;
}

/** The accounts handlers' services, with the family's name and time zone they answer. */
export interface AccountsHandlersDependencies extends AccountsServices {
  readonly familyProfile: FamilyProfile;
}

/**
 * The accounts routes' handlers, with the per-address limit on set-up links, which invitations
 * share.
 */
export function createAccountsHandlers(
  services: AccountsHandlersDependencies,
  clock: Clock,
): RouteHandlers {
  const setupLinkUses = new RateLimiter(setupLinkRules, clock);
  const { familyProfile } = services;

  const usingSetupLink = (context: RequestContext): void => {
    const address = clientAddressKey(context.clientAddress);
    setupLinkUses.assertAllowed(address);
    setupLinkUses.record(address);
  };

  /** The signed-in session's answer, with the family's details only a signed-in member learns. */
  const sessionAnswer: SessionAnswer = (member, session) =>
    signedInSession(
      member,
      session,
      familyProfile.current(),
      services.sessionStatus.adminEnrolmentDue(member),
    );

  /** The browser's sign-in waiting for its second factor, so a reload keeps the code step. */
  const secondFactorPending = (context: RequestContext): SecondFactorPending | null => {
    const pending = services.signInChallenges.pending(
      context.familyId,
      context.challengeCookie.token,
    );
    return pending === null ? null : pendingBody(pending);
  };

  /** Ends the session the browser had before, sets the new one's cookie, and answers it. */
  const startSession = (context: RequestContext, signedIn: SignedIn): SignedInSession => {
    if (context.caller !== null && context.caller.sessionId !== signedIn.sessionId) {
      services.signOut.execute(context.caller, auditOriginOf(context));
    }
    // A renewed app session keeps its token, which it sends as a header, not a cookie.
    if (signedIn.token !== null) {
      context.sessionCookie.set(signedIn.token, signedIn.cookieMaxAgeSeconds);
    }
    // A sign-in that waited for its code is done, or another sign-in took its place.
    if (context.challengeCookie.token !== undefined) context.challengeCookie.clear();
    return sessionAnswer(signedIn.member, signedIn);
  };

  const familyName = (): string | null => familyProfile.current().name;

  return {
    ...createMembersHandlers(services, {
      usingSetupLink,
      startSession,
      sessionAnswer,
      familyName,
    }),
    ...createProfileHandlers(services, clock),
    ...createMemberPermissionsHandlers(services),
    ...createConnectionsHandlers(services),
    ...createAssistantsHandlers(services),
    ...createSignInMethodsHandlers(services),
    ...createSsoHandlers(services, { usingSetupLink }),
    ...createPasskeysHandlers(services, { usingSetupLink, startSession }),
    ...createAppSignInHandlers(services, sessionAnswer),

    ...handle(accountsRoutes.getSession, (_input, context) => {
      const member =
        context.caller === null
          ? undefined
          : services.sessionStatus.signedInMember(context.familyId, context.caller.memberId);
      if (context.caller === null || member === undefined) {
        return {
          status: 200,
          body: {
            signedIn: false,
            needsSetup: services.sessionStatus.needsSetup(context.familyId),
            secondFactorPending: secondFactorPending(context),
          },
        };
      }
      return { status: 200, body: sessionAnswer(member, context.caller) };
    }),

    ...handle(accountsRoutes.signIn, ({ body }, context) =>
      answeringProblems(async () => {
        const outcome = await services.signIn.execute(context.familyId, body, {
          sharedDevice: body.sharedDevice,
          origin: auditOriginOf(context),
        });
        if (outcome.kind === "signed-in") {
          return { status: 200, body: startSession(context, outcome.signedIn) };
        }
        context.challengeCookie.set(outcome.challengeToken);
        return {
          status: 200,
          body: { signedIn: false, secondFactorRequired: true, ...pendingBody(outcome) },
        };
      }),
    ),

    ...handle(accountsRoutes.verifySecondFactor, ({ body }, context) =>
      answeringProblems(async () => {
        const challengeToken = context.challengeCookie.token;
        if (challengeToken === undefined) throw new SignInChallengeInvalid();
        const answer =
          body.method === "passkey" ? { ...body, challenge: takeWebauthnChallenge(context) } : body;
        let signedIn: SignedIn;
        try {
          signedIn = await services.verifySecondFactor.execute(
            context.familyId,
            challengeToken,
            answer,
            auditOriginOf(context),
          );
        } catch (error) {
          // A voided or expired challenge's cookie is of no more use.
          if (services.signInChallenges.pending(context.familyId, challengeToken) === null) {
            context.challengeCookie.clear();
          }
          throw error;
        }
        return { status: 200, body: startSession(context, signedIn) };
      }),
    ),

    ...handle(accountsRoutes.signOut, (_input, context) => {
      if (context.caller !== null) {
        services.signOut.execute(context.caller, auditOriginOf(context));
      }
      context.sessionCookie.clear();
      if (context.challengeCookie.token !== undefined) context.challengeCookie.clear();
      return {
        status: 200,
        body: {
          signedIn: false,
          needsSetup: services.sessionStatus.needsSetup(context.familyId),
          secondFactorPending: null,
        },
      };
    }),

    ...handle(accountsRoutes.confirmSignIn, ({ body }, context) =>
      answeringProblems(async () => {
        const caller = signedInCaller(context);
        const signedIn = await services.confirmSignIn.execute(
          caller,
          body.password,
          auditOriginOf(context),
        );
        return { status: 200, body: startSession(context, signedIn) };
      }),
    ),

    ...handle(sessionsRoutes.listOwnSessions, (_input, context) => ({
      status: 200,
      body: { sessions: services.listSessions.execute(signedInCaller(context)).map(sessionBody) },
    })),

    ...handle(sessionsRoutes.endOwnSession, ({ params }, context) =>
      answeringProblems(() => {
        const caller = signedInCaller(context);
        services.endSession.execute(caller, params.sessionId, auditOriginOf(context));
        if (params.sessionId === caller.sessionId) context.sessionCookie.clear();
        return { status: 204 };
      }),
    ),

    ...handle(sessionsRoutes.endAllOwnSessions, (_input, context) => {
      services.endAllSessions.execute(signedInCaller(context), auditOriginOf(context));
      context.sessionCookie.clear();
      return { status: 204 };
    }),

    ...handle(accountsRoutes.inspectSetupLink, ({ body }, context) =>
      answeringProblems(() => {
        usingSetupLink(context);
        const usable = services.inspectSetupLink.execute(context.familyId, body.token);
        const family = familyProfile.current();
        if (!("member" in usable)) {
          return {
            status: 200,
            body: {
              purpose: "first-admin",
              familyName: family.name,
              serverTimeZone: familyProfile.serverTimeZone(),
            },
          };
        }
        const { member } = usable;
        return {
          status: 200,
          body: {
            purpose: usable.link.purpose,
            familyName: family.name,
            username: member.username,
            displayName: member.displayName,
            role: member.role,
          },
        };
      }),
    ),

    ...handle(accountsRoutes.completeSetup, ({ body }, context) =>
      answeringProblems(async () => {
        usingSetupLink(context);
        const completed = await services.completeSetup.execute(
          context.familyId,
          { ...body, webauthnChallenge: takeWebauthnChallenge(context) },
          auditOriginOf(context),
        );
        return {
          status: 200,
          body: {
            ...startSession(context, completed.signedIn),
            recoveryCodes: completed.recoveryCodes,
          },
        };
      }),
    ),

    ...handle(accountsRoutes.startSetupSecondFactor, ({ body }, context) =>
      answeringProblems(async () => {
        usingSetupLink(context);
        const enrolment = await services.startSetupSecondFactor.execute(
          context.familyId,
          body.token,
        );
        return { status: 200, body: enrolmentBody(enrolment) };
      }),
    ),

    ...handle(accountsRoutes.checkSetupSecondFactor, ({ body }, context) =>
      answeringProblems(() => {
        usingSetupLink(context);
        const enrolmentToken = services.checkSetupSecondFactor.execute(
          context.familyId,
          body.token,
          body.enrolmentToken,
          body.code,
        );
        return { status: 200, body: { enrolmentToken } };
      }),
    ),

    ...handle(accountsRoutes.listMembers, (_input, context) => ({
      status: 200,
      body: {
        members: services.listMembers
          .execute(context.familyId)
          .map((member) => memberBody(member, services.signInMethods.countFor(member))),
      },
    })),

    ...handle(accountsRoutes.addMember, ({ body }, context) =>
      answeringProblems(() => {
        const added = services.addMember.execute(
          signedInCaller(context),
          body,
          auditOriginOf(context),
        );
        return {
          status: 201,
          body: {
            member: memberBody(added.member, services.signInMethods.countFor(added.member)),
            setupLink: {
              url: added.setupLink.url,
              expiresAt: added.setupLink.expiresAt.toISOString(),
            },
          },
        };
      }),
    ),
  };
}

/** Binds the platform's callers to the accounts sessions and integration sessions. */
export function sessionCallerResolver(
  resolveSession: ResolveSession,
  resolveConnection: ResolveConnection,
): CallerResolver {
  return {
    resolveConnection(familyId, { token, transport }): ConnectionCaller | null {
      if (transport !== "bearer") return null;
      const connection = resolveConnection.execute(familyId, token);
      if (connection === null) return null;
      return {
        connectionId: connection.id,
        familyId: connection.familyId,
        permissionFor: (moduleKey) =>
          resolveConnection.permissionNow(familyId, connection.id, moduleKey),
        hasAbility: (ability) => resolveConnection.hasAbilityNow(familyId, connection.id, ability),
      };
    },
    resolve(familyId, { token, transport }): Caller | null {
      const client = transport === "bearer" ? "app" : "browser";
      const resolved = resolveSession.execute(familyId, token, client);
      if (resolved === null) return null;
      const { member, session, adminEnrolmentDue } = resolved;
      return {
        memberId: member.id,
        familyId: member.familyId,
        role: member.role,
        // docs/accounts-and-access/decisions/0003: an admin acts as one only with a second factor
        // and their recovery codes saved.
        isAdmin: member.isAdmin && adminEnrolmentDue === null,
        secondFactorEnrolmentRequired: adminEnrolmentDue !== null,
        sessionId: session.id,
        sessionClient: session.client,
        sharedDevice: session.sharedDevice,
        recentSignInUntil: recentSignInUntil(session),
        passwordChangeRequired: member.passwordChangeRequired,
      };
    },
  };
}

function pendingBody(pending: PendingSecondFactor): SecondFactorPending {
  return { methods: [...pending.methods], expiresAt: pending.expiresAt.toISOString() };
}

function sessionBody({ session, current, endsAt }: MemberSession): AccountSession {
  return {
    id: session.id,
    current,
    client: session.client,
    sharedDevice: session.sharedDevice,
    userAgent: session.userAgent,
    ip: session.ip,
    signedInAt: session.createdAt.toISOString(),
    lastUsedAt: session.lastUsedAt.toISOString(),
    endsAt: endsAt.toISOString(),
  };
}
