import { problemTypes, type ConnectionAbilities } from "@nothomealone/contracts";
import type { ConnectionCaller } from "../http/caller.ts";
import { HttpProblem } from "../http/problems.ts";
import type { RequestContext } from "../http/request-context.ts";

/** The connection a request comes from, once an admin gave it the ability; `detail` says which. */
export function connectionWithAbility(
  { connection }: RequestContext,
  ability: keyof ConnectionAbilities,
  detail: string,
): ConnectionCaller {
  // The guard lets only connections in, so a miss fails closed.
  if (connection === null) throw new HttpProblem(403, problemTypes.forbidden);
  if (!connection.hasAbility(ability)) {
    throw new HttpProblem(403, problemTypes.connectionAbilityNeeded, { detail });
  }
  return connection;
}
