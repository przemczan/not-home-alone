import {
  accountsRoutes,
  type Member as MemberBody,
  type SignedInSession,
} from "@nothomealone/contracts";
import type { Clock } from "../../../../platform/clock.ts";
import type { Caller, CallerResolver } from "../../../../platform/http/caller.ts";
import { clientAddressKey, RateLimiter } from "../../../../platform/http/rate-limit.ts";
import {
  auditOriginOf,
  type RequestContext,
} from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { AddMember } from "../../application/add-member.ts";
import type { CompleteSetup } from "../../application/complete-setup.ts";
import type { ConfirmSignIn } from "../../application/confirm-sign-in.ts";
import type { InspectSetupLink } from "../../application/inspect-setup-link.ts";
import type { ListMembers } from "../../application/list-members.ts";
import type { ResolveSession } from "../../application/resolve-session.ts";
import type { SessionStatus } from "../../application/session-status.ts";
import type { SignedIn } from "../../application/session-starter.ts";
import type { SignIn } from "../../application/sign-in.ts";
import type { SignOut } from "../../application/sign-out.ts";
import type { Member } from "../../domain/member.ts";
import { recentSignInUntil, SESSION_MAX_LIFETIME_MS } from "../../domain/session.ts";
import { answeringProblems } from "./problems.ts";

const MINUTE_MS = 60 * 1000;

/**
 * docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md, per address. The sign-in limits
 * are the use cases' own, through `SignInAttempts`.
 */
const setupLinkRules = [{ limit: 20, windowMs: MINUTE_MS }];

const SESSION_COOKIE_MAX_AGE_SECONDS = SESSION_MAX_LIFETIME_MS / 1000;

export interface AccountsServices {
  readonly signIn: SignIn;
  readonly signOut: SignOut;
  readonly confirmSignIn: ConfirmSignIn;
  readonly sessionStatus: SessionStatus;
  readonly inspectSetupLink: InspectSetupLink;
  readonly completeSetup: CompleteSetup;
  readonly listMembers: ListMembers;
  readonly addMember: AddMember;
}

/** The accounts routes' handlers, with the per-address limit on set-up links. */
export function createAccountsHandlers(services: AccountsServices, clock: Clock): RouteHandlers {
  const setupLinkUses = new RateLimiter(setupLinkRules, clock);

  const usingSetupLink = (context: RequestContext): void => {
    const address = clientAddressKey(context.clientAddress);
    setupLinkUses.assertAllowed(address);
    setupLinkUses.record(address);
  };

  /** Ends the session the browser had before, sets the new one's cookie, and answers it. */
  const startSession = (context: RequestContext, signedIn: SignedIn): SignedInSession => {
    if (context.caller !== null && context.caller.sessionId !== signedIn.sessionId) {
      services.signOut.execute(context.caller, auditOriginOf(context));
    }
    context.sessionCookie.set(signedIn.token, SESSION_COOKIE_MAX_AGE_SECONDS);
    return signedInSession(signedIn.member, signedIn.recentSignInUntil);
  };

  return {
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
          },
        };
      }
      return { status: 200, body: signedInSession(member, context.caller.recentSignInUntil) };
    }),

    ...handle(accountsRoutes.signIn, ({ body }, context) =>
      answeringProblems(async () => {
        const signedIn = await services.signIn.execute(
          context.familyId,
          body.username,
          body.password,
          auditOriginOf(context),
        );
        return { status: 200, body: startSession(context, signedIn) };
      }),
    ),

    ...handle(accountsRoutes.signOut, (_input, context) => {
      if (context.caller !== null) {
        services.signOut.execute(context.caller, auditOriginOf(context));
      }
      context.sessionCookie.clear();
      return {
        status: 200,
        body: { signedIn: false, needsSetup: services.sessionStatus.needsSetup(context.familyId) },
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

    ...handle(accountsRoutes.inspectSetupLink, ({ body }, context) =>
      answeringProblems(() => {
        usingSetupLink(context);
        const usable = services.inspectSetupLink.execute(context.familyId, body.token);
        if (!("member" in usable)) return { status: 200, body: { purpose: "first-admin" } };
        const { member } = usable;
        return {
          status: 200,
          body: {
            purpose: "member",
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
        const signedIn = await services.completeSetup.execute(
          context.familyId,
          body,
          auditOriginOf(context),
        );
        return { status: 200, body: startSession(context, signedIn) };
      }),
    ),

    ...handle(accountsRoutes.listMembers, (_input, context) => ({
      status: 200,
      body: { members: services.listMembers.execute(context.familyId).map(memberBody) },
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
            member: memberBody(added.member),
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

/** Binds the platform's callers to the accounts sessions. */
export function sessionCallerResolver(resolveSession: ResolveSession): CallerResolver {
  return {
    resolve(familyId, token): Caller | null {
      const resolved = resolveSession.execute(familyId, token);
      if (resolved === null) return null;
      const { member, session } = resolved;
      return {
        memberId: member.id,
        familyId: member.familyId,
        role: member.role,
        isAdmin: member.isAdmin,
        sessionId: session.id,
        recentSignInUntil: recentSignInUntil(session),
      };
    },
  };
}

/** The caller of a route whose access needs one; the guard has checked that already. */
function signedInCaller(context: RequestContext): Caller {
  if (context.caller === null) throw new Error("A signed-in route ran without a caller");
  return context.caller;
}

function signedInSession(member: Member, recentUntil: Date): SignedInSession {
  return {
    signedIn: true,
    member: {
      id: member.id,
      username: member.username,
      displayName: member.displayName,
      role: member.role,
      isAdmin: member.isAdmin,
    },
    recentSignInUntil: recentUntil.toISOString(),
  };
}

function memberBody(member: Member): MemberBody {
  return {
    id: member.id,
    displayName: member.displayName,
    role: member.role,
    isAdmin: member.isAdmin,
  };
}
