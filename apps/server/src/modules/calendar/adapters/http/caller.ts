import { problemTypes } from "@nothomealone/contracts";
import { notForConnections } from "../../../../platform/http/access-guard.ts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import type { Actor, Viewer } from "../../application/actor.ts";

/**
 * The signed-in member a module route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
export function callerOf(context: RequestContext): Omit<Actor, "permission"> {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

/** Who a route open to connections answers: the member, or the integration session. */
export function viewerOf(context: RequestContext): Viewer {
  if (context.connection === null) return callerOf(context);
  return { familyId: context.connection.familyId, memberId: null };
}

/** Refuses an integration session, for what only a member may ask of a route open to both. */
export function requireMember(context: RequestContext): void {
  if (context.connection !== null) throw notForConnections();
}
