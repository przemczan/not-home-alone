import { accountsRoutes, type SignedInSession } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";
import { rememberSession } from "./session.ts";

/** What a set-up link sets up, without using it. */
export function useSetupLink(token: string) {
  return useQuery({
    queryKey: ["setup-link", token],
    queryFn: () => callRoute(accountsRoutes.inspectSetupLink, { body: { token } }),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}

export interface SetupInput {
  readonly token: string;
  readonly password: string;
  /** The first admin's own; a member added beforehand has theirs already. */
  readonly username?: string;
  readonly displayName?: string;
  /** The first admin's name for the family; left out for none. */
  readonly familyName?: string;
  /** The family's time zone, which the first admin confirms. */
  readonly timeZone?: string;
}

/** Uses a set-up link, which signs the member in. */
export function useCompleteSetup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SetupInput) => callRoute(accountsRoutes.completeSetup, { body: input }),
    onSuccess: (session: SignedInSession) => {
      rememberSession(queryClient, session);
    },
  });
}
