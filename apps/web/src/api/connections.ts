import {
  connectionsRoutes,
  type ConnectionAbilities,
  type IntegrationSessionModule,
  type IntegrationSessionPermission,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { auditLogQueryKey } from "./audit-log.ts";
import { callRoute } from "./client.ts";
import { locationConnectionsQueryKey } from "./location.ts";

export const connectionsQueryKey = ["connections"] as const;

/** An integration session's name and what it may reach, each given whole. */
export interface IntegrationSessionFields {
  readonly name: string;
  readonly modules: Record<IntegrationSessionModule, IntegrationSessionPermission>;
  readonly abilities: ConnectionAbilities;
}

/** The family's connections, members' assistants included. Admins only. */
export function useConnections() {
  return useQuery({
    queryKey: connectionsQueryKey,
    queryFn: () => callRoute(connectionsRoutes.listConnections),
  });
}

/**
 * Asks again for the connections, the audit log and what connections know of members. Never
 * awaited: a token just made shows at once, however long the list takes.
 */
function useRefreshConnections() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: connectionsQueryKey });
    void queryClient.invalidateQueries({ queryKey: auditLogQueryKey });
    void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
  };
}

/** Makes an integration session; answers its token this once, so the cache never keeps it. */
export function useCreateIntegrationSession() {
  return useMutation({
    mutationFn: (fields: IntegrationSessionFields) =>
      callRoute(connectionsRoutes.createIntegrationSession, { body: fields }),
    gcTime: 0,
    onSettled: useRefreshConnections(),
  });
}

/** Changes an integration session, at once for its open sockets too. */
export function useChangeIntegrationSession() {
  return useMutation({
    mutationFn: ({
      connectionId,
      fields,
    }: {
      readonly connectionId: string;
      readonly fields: IntegrationSessionFields;
    }) =>
      callRoute(connectionsRoutes.changeIntegrationSession, {
        params: { connectionId },
        body: fields,
      }),
    onSettled: useRefreshConnections(),
  });
}

/** Gives an integration session a new token, answered this once; the old one stops working. */
export function useReplaceIntegrationSessionToken() {
  return useMutation({
    mutationFn: (connectionId: string) =>
      callRoute(connectionsRoutes.replaceIntegrationSessionToken, { params: { connectionId } }),
    gcTime: 0,
    onSettled: useRefreshConnections(),
  });
}

/** Ends a connection of any kind for good. */
export function useEndConnection() {
  return useMutation({
    mutationFn: (connectionId: string) =>
      callRoute(connectionsRoutes.endConnection, { params: { connectionId } }),
    onSettled: useRefreshConnections(),
  });
}
