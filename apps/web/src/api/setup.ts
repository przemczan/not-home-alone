import {
  accountsRoutes,
  passkeysRoutes,
  type CompletedSetup,
  type PasskeyRegistration,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";
import { makePasskey } from "./passkey-ceremony.ts";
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
export interface SetupTotp {
  readonly enrolmentToken: string;
  readonly code: string;
}

/** A passkey the browser made with the options of `useCreateSetupPasskey`. */
export interface NewPasskey {
  readonly response: PasskeyRegistration;
}

/** The second factor a first-admin or admin-reset link enrols: an authenticator app or a passkey. */
export type SetupSecondFactor = SetupTotp | { readonly passkey: NewPasskey };

export interface SetupInput {
  readonly token: string;
  /** Required unless a member's link sets a passkey instead. */
  readonly password?: string;
  /** A member's link only: a passkey instead of a password. */
  readonly passkey?: NewPasskey;
  /** The first admin's own; a member added beforehand has theirs already. */
  readonly username?: string;
  readonly displayName?: string;
  /** The first admin's name for the family; left out for none. */
  readonly familyName?: string;
  /** The family's time zone, which the first admin confirms. */
  readonly timeZone?: string;
  /** The admin's authenticator app or passkey, which a first-admin or admin-reset link enrols. */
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
    mutationFn: (input: SetupTotp & { readonly token: string }) =>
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

/** What a set-up link's passkey is made for: the first admin gives the names they set up with. */
export interface SetupPasskeyFor {
  readonly token: string;
  readonly username?: string;
  readonly displayName?: string;
}

/**
 * Makes the passkey a set-up link adds, without using the link: a member's instead of a password,
 * or an admin's second factor, which `useCompleteSetup` then sends. Answers null when the member
 * cancelled.
 */
export function useCreateSetupPasskey() {
  return useMutation({
    mutationFn: (input: SetupPasskeyFor) =>
      makePasskey(
        () => callRoute(passkeysRoutes.startSetupPasskey, { body: input }),
        (response) => Promise.resolve(response),
      ),
  });
}
