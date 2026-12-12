import { problemTypes, type RouteDefinition } from "@nothomealone/contracts";
import type { Caller } from "./caller.ts";
import { HttpProblem } from "./problems.ts";

export type RouteAccess = Pick<RouteDefinition, "access" | "recentSignIn">;

/**
 * Why the caller may not call a route with this access, as the problem to answer, or undefined when
 * they may: 401 `sign-in-required` when signed out, 403 `forbidden` without the role, and 403
 * `recent-sign-in-required` when the route needs a sign-in within the last 10 minutes.
 */
export function accessRefusal(
  route: RouteAccess,
  caller: Caller | null,
  now: Date,
): HttpProblem | undefined {
  if (route.access === "public") return undefined;
  if (caller === null) return new HttpProblem(401, problemTypes.signInRequired);
  if (!hasRole(route.access, caller)) return new HttpProblem(403, problemTypes.forbidden);
  if (route.recentSignIn === true && caller.recentSignInUntil.getTime() <= now.getTime()) {
    return new HttpProblem(403, problemTypes.recentSignInRequired);
  }
  return undefined;
}

function hasRole(access: Exclude<RouteAccess["access"], "public">, caller: Caller): boolean {
  if (access === "member") return true;
  if (caller.role !== "parent") return false;
  return access === "parent" || caller.isAdmin;
}
