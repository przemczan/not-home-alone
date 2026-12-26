import { problemTypes, whoIsHomeRoutes, type WhoIsHome } from "@nothomealone/contracts";
import { HttpProblem } from "../http/problems.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { ModuleHomeOrAway } from "./module-definition.ts";

/** The answer of an instance none of whose modules keeps the choice. */
const nobodyShares: WhoIsHome = { members: [], everyoneOut: false };

/**
 * Who is home, for a connection with the ability to know it (docs/integrations/api.md). A route of
 * the platform's, since the module's own answer nothing while it is switched off.
 */
export function createWhoIsHomeHandlers(homeOrAway: ModuleHomeOrAway | undefined): RouteHandlers {
  return handle(whoIsHomeRoutes.getWhoIsHome, (_input, { connection }) => {
    // The guard lets only connections in, so a miss fails closed.
    if (connection === null) throw new HttpProblem(403, problemTypes.forbidden);
    if (!connection.mayKnowWhoIsHome()) {
      throw new HttpProblem(403, problemTypes.connectionAbilityNeeded, {
        detail: "An admin hasn't let this connection know who is home.",
      });
    }
    return { status: 200, body: homeOrAway?.whoIsHome(connection.familyId) ?? nobodyShares };
  });
}
