import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import type { Actor } from "../../application/actor.ts";

/** The caller, whom each route's guard let through signed in. */
export function actorOf(context: RequestContext): Actor {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, sharedDevice } = context.caller;
  return { familyId, memberId, role, sharedDevice };
}

/** The caller's session, which an open map's watching is kept by. */
export function sessionIdOf(context: RequestContext): string {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  return context.caller.sessionId;
}
