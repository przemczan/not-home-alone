import {
  connectionsRoutes,
  integrationSessionRoutes,
  problemTypes,
  type Connection as ConnectionBody,
} from "@nothomealone/contracts";
import type { ConnectionCaller } from "../../../../platform/http/caller.ts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { ManageConnections, ReadThisConnection } from "../../application/connections.ts";
import type { ListMembers } from "../../application/list-members.ts";
import type { Connection } from "../../domain/connection.ts";
import type { FamilyProfile } from "../../ports/family-profile.ts";
import { signedInCaller } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";

/** The family's connections (docs/integrations/api.md#routes), and what one reads of itself. */
export interface ConnectionsServices {
  readonly manageConnections: ManageConnections;
  readonly readThisConnection: ReadThisConnection;
  readonly listMembers: ListMembers;
  /** The running server's version, which the connection test answers. */
  readonly release: string;
}

export function createConnectionsHandlers(
  services: ConnectionsServices & { readonly familyProfile: FamilyProfile },
): RouteHandlers {
  const { manageConnections } = services;
  return {
    ...handle(connectionsRoutes.listConnections, (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { connections: manageConnections.list(signedInCaller(context)).map(connectionBody) },
      })),
    ),
    ...handle(connectionsRoutes.createIntegrationSession, ({ body }, context) =>
      answeringProblems(() => {
        const made = manageConnections.make(signedInCaller(context), body, auditOriginOf(context));
        return {
          status: 201,
          body: { connection: connectionBody(made.connection), token: made.token },
        };
      }),
    ),
    ...handle(connectionsRoutes.changeIntegrationSession, ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: connectionBody(
          manageConnections.change(
            signedInCaller(context),
            params.connectionId,
            body,
            auditOriginOf(context),
          ),
        ),
      })),
    ),
    ...handle(connectionsRoutes.replaceIntegrationSessionToken, ({ params }, context) =>
      answeringProblems(() => {
        const replaced = manageConnections.replaceToken(
          signedInCaller(context),
          params.connectionId,
          auditOriginOf(context),
        );
        return {
          status: 200,
          body: { connection: connectionBody(replaced.connection), token: replaced.token },
        };
      }),
    ),
    ...handle(connectionsRoutes.endConnection, ({ params }, context) =>
      answeringProblems(() => {
        manageConnections.end(signedInCaller(context), params.connectionId, auditOriginOf(context));
        return { status: 204 };
      }),
    ),
    ...handle(integrationSessionRoutes.getThisConnection, (_input, context) =>
      answeringProblems(() => {
        const { familyId, connectionId } = callingConnection(context);
        const connection = services.readThisConnection.execute(familyId, connectionId);
        return {
          status: 200,
          body: {
            id: connection.id,
            name: connection.name,
            familyId,
            familyName: services.familyProfile.current().name,
            version: services.release,
            modules: modulesBody(connection),
            abilities: { ...connection.abilities },
          },
        };
      }),
    ),
    ...handle(integrationSessionRoutes.listMembersForConnection, (_input, context) => ({
      status: 200,
      body: {
        members: services.listMembers
          .execute(callingConnection(context).familyId)
          .filter((member) => member.removedAt === null)
          .map(({ id, displayName, colour, customColour }) => ({
            id,
            displayName,
            colour,
            customColour,
          })),
      },
    })),
  };
}

/** The route's integration session; the guard has checked it already, so a miss fails closed. */
function callingConnection(context: RequestContext): ConnectionCaller {
  if (context.connection === null) throw new HttpProblem(403, problemTypes.forbidden);
  return context.connection;
}

function connectionBody(connection: Connection): ConnectionBody {
  return {
    id: connection.id,
    kind: connection.kind,
    name: connection.name,
    madeBy: connection.madeBy,
    memberId: connection.memberId,
    createdAt: connection.createdAt.toISOString(),
    lastUsedAt: connection.lastUsedAt?.toISOString() ?? null,
    modules: modulesBody(connection),
    abilities: { ...connection.abilities },
  };
}

function modulesBody({ modules }: Connection): ConnectionBody["modules"] {
  return modules.map(({ key, permission }) => ({ key, permission }));
}
