import { accountsRoutes, sessionsRoutes, type Session } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ownSignInsQueryKey } from "./audit-log.ts";
import { callRoute } from "./client.ts";

export const ownSessionsQueryKey = ["own-sessions"] as const;

/** Every device the member is signed in on, last used first, the current one marked. */
export function useOwnSessions() {
  return useQuery({
    queryKey: ownSessionsQueryKey,
    queryFn: () => callRoute(sessionsRoutes.listOwnSessions),
  });
}

/** Which sessions to end: one by its id, or every one of the member's. */
export type SessionsToEnd =
  { readonly sessionId: string; readonly current: boolean } | { readonly all: true };

/**
 * Ends one of the member's sessions or all of them. Ending the current one signs this device out:
 * it answers the signed-out session then, for the caller to leave the page and `forgetMember`;
 * otherwise undefined.
 */
export function useEndSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (toEnd: SessionsToEnd): Promise<Session | undefined> => {
      if ("all" in toEnd) {
        await callRoute(sessionsRoutes.endAllOwnSessions);
      } else {
        await callRoute(sessionsRoutes.endOwnSession, { params: { sessionId: toEnd.sessionId } });
      }
      const endedCurrent = "all" in toEnd || toEnd.current;
      return endedCurrent ? callRoute(accountsRoutes.getSession) : undefined;
    },
    onSuccess: async (signedOut) => {
      if (signedOut !== undefined) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ownSessionsQueryKey }),
        queryClient.invalidateQueries({ queryKey: ownSignInsQueryKey }),
      ]);
    },
    // A session can end elsewhere meanwhile (another device, a timeout, the hourly sweep), which
    // answers not-found: list them again so its card doesn't stay to fail every retry.
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: ownSessionsQueryKey });
    },
  });
}
