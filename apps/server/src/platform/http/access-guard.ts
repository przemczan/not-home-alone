import {
  problemTypes,
  type ModuleRouteDefinition,
  type PlatformRouteDefinition,
} from "@nothomealone/contracts";
import type { Caller, ConnectionCaller } from "./caller.ts";
import { HttpProblem } from "./problems.ts";

export type RouteAccess = Pick<
  PlatformRouteDefinition,
  "access" | "recentSignIn" | "whilePasswordChangeRequired"
>;

/**
 * Why the caller may not call a route with this access, as the problem to answer, or undefined when
 * they may: 401 `sign-in-required` when signed out, 403 `password-change-required` until a one-time
 * password is replaced, 403 `forbidden` without the role, and 403 `recent-sign-in-required` when
 * the route needs a sign-in within the last 10 minutes. An admin route refuses a member marked admin
 * who has no second factor yet with 403 `second-factor-enrolment-required`, so they learn what
 * lets them.
 */
export function accessRefusal(
  route: RouteAccess,
  caller: Caller | null,
  now: Date,
): HttpProblem | undefined {
  if (route.access === "public") return undefined;
  if (caller === null) return signInRequired();
  const passwordChange = passwordChangeRefusal(route, caller);
  if (passwordChange !== undefined) return passwordChange;
  if (!hasRole(route.access, caller)) return roleRefusal(route.access, caller);
  return recentSignInRefusal(route, caller, now);
}

/**
 * Decides who may call a module route, from the module's switch and the caller's permission on it;
 * the server refuses to register a module route without one.
 */
export interface ModuleAccessGuard {
  /** Why the caller may not call the module route now, as the problem to answer, or undefined. */
  refusal(route: ModuleRouteDefinition, caller: Caller | null, now: Date): HttpProblem | undefined;
  /**
   * Why an integration session may not call the module route now, or undefined when the route is
   * open to connections, its module on and the session's permission on it at least view.
   */
  connectionRefusal(
    route: ModuleRouteDefinition,
    connection: ConnectionCaller,
  ): HttpProblem | undefined;
}

/** 403 `not-for-connections`: the route takes a member's session, never a connection's token. */
export function notForConnections(): HttpProblem {
  return new HttpProblem(403, problemTypes.notForConnections);
}

export function signInRequired(): HttpProblem {
  return new HttpProblem(401, problemTypes.signInRequired);
}

/**
 * 403 `password-change-required` while the caller must replace a one-time password, on every
 * signed-in route but the few marked to answer them
 * (docs/accounts-and-access/decisions/0006-members-without-email.md).
 */
export function passwordChangeRefusal(
  route: Pick<PlatformRouteDefinition | ModuleRouteDefinition, "whilePasswordChangeRequired">,
  caller: Caller,
): HttpProblem | undefined {
  if (caller.passwordChangeRequired && route.whilePasswordChangeRequired !== true) {
    return new HttpProblem(403, problemTypes.passwordChangeRequired);
  }
  return undefined;
}

/** 403 `recent-sign-in-required` when the route needs a recent sign-in the caller doesn't have. */
export function recentSignInRefusal(
  route: Pick<PlatformRouteDefinition | ModuleRouteDefinition, "recentSignIn">,
  caller: Caller,
  now: Date,
): HttpProblem | undefined {
  if (route.recentSignIn === true && caller.recentSignInUntil.getTime() <= now.getTime()) {
    return new HttpProblem(403, problemTypes.recentSignInRequired);
  }
  return undefined;
}

function roleRefusal(
  access: Exclude<RouteAccess["access"], "public">,
  caller: Caller,
): HttpProblem {
  if (caller.secondFactorEnrolmentRequired && hasRole(access, { ...caller, isAdmin: true })) {
    return new HttpProblem(403, problemTypes.secondFactorEnrolmentRequired);
  }
  return new HttpProblem(403, problemTypes.forbidden);
}

function hasRole(access: Exclude<RouteAccess["access"], "public">, caller: Caller): boolean {
  if (access === "connection") return false;
  if (access === "member") return true;
  if (caller.role !== "parent") return false;
  return access === "parent" || caller.isAdmin;
}
