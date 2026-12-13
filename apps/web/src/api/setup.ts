import { accountsRoutes, type CompletedSetup } from "@nothomealone/contracts";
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

/** The authenticator app a set-up enrols: its enrolment, confirmed by its first code. */
export interface SetupSecondFactor {
  readonly enrolmentToken: string;
  readonly code: string;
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
  /** The admin's authenticator app, which a first-admin or admin-reset link enrols. */
  readonly secondFactor?: SetupSecondFactor;
}

/**
 * Starts the authenticator app a first-admin or admin-reset link enrols, once `enabled`: its QR
 * code, setup key and enrolment token. Refetching starts a new one, as when it expired.
 */
export function useSetupSecondFactor(token: string, enabled: boolean) {
  return useQuery({
    queryKey: ["setup-second-factor", token],
    queryFn: () => callRoute(accountsRoutes.startSetupSecondFactor, { body: { token } }),
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}

/** Checks the authenticator app's first code; answers the enrolment token to set up with. */
export function useCheckSetupSecondFactor() {
  return useMutation({
    mutationFn: (input: SetupSecondFactor & { readonly token: string }) =>
      callRoute(accountsRoutes.checkSetupSecondFactor, { body: input }),
  });
}

/**
 * Uses a set-up link, which signs the member in. An admin's set-up also answers their recovery
 * codes, shown only this once, which the session leaves out.
 */
export function useCompleteSetup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SetupInput) => callRoute(accountsRoutes.completeSetup, { body: input }),
    onSuccess: ({ recoveryCodes: _recoveryCodes, ...session }: CompletedSetup) => {
      rememberSession(queryClient, session);
    },
  });
}
