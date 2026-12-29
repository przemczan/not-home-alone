import {
  placesForConnectionsRoutes,
  whoIsHomeRoutes,
  type PlacesForConnections,
} from "@nothomealone/contracts";
import type { ConnectionCaller } from "../http/caller.ts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import { connectionWithAbility } from "./connection-ability.ts";
import type { ModuleConnectionPlaces } from "./module-definition.ts";

/** The answer of an instance none of whose modules keeps the choice. */
const nobodyChoseIt: PlacesForConnections = { places: [], members: [] };

/**
 * Which ticked places members are at, for a connection with the ability to know it
 * (docs/integrations/api.md). Routes of the platform's, since the module's own answer nothing while
 * it is switched off.
 */
export function createWhoIsHomeHandlers(
  connectionPlaces: ModuleConnectionPlaces | undefined,
): RouteHandlers {
  const placesFor = (context: RequestContext): PlacesForConnections => {
    const { familyId } = knowing(context);
    return connectionPlaces?.placesFor(familyId) ?? nobodyChoseIt;
  };
  return {
    ...handle(placesForConnectionsRoutes.getPlacesForConnections, (_input, context) => ({
      status: 200,
      body: placesFor(context),
    })),
    // Home or away ended: an integration that still reads it must show unknown, never away.
    ...handle(whoIsHomeRoutes.getWhoIsHome, (_input, context) => ({
      status: 200,
      body: {
        members: placesFor(context).members.map(({ memberId }) => ({ memberId, state: "unknown" })),
        everyoneOut: false,
      },
    })),
  };
}

function knowing(context: RequestContext): ConnectionCaller {
  return connectionWithAbility(
    context,
    "knowWhoIsHome",
    "An admin hasn't let this connection know which places members are at.",
  );
}
