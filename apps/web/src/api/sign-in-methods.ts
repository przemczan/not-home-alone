import { passkeysRoutes, signInMethodsRoutes } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ownSignInsQueryKey } from "./audit-log.ts";
import { callRoute } from "./client.ts";
import { makePasskey } from "./passkey-ceremony.ts";
import { sessionQueryKey } from "./session.ts";
import { ownSessionsQueryKey } from "./sessions.ts";

export const ownSignInMethodsQueryKey = ["own-sign-in-methods"] as const;

/**
 * The member's ways of signing in, their second factors and how many recovery codes are left;
 * asked only while `enabled`.
 */
export function useOwnSignInMethods({ enabled = true }: { readonly enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ownSignInMethodsQueryKey,
    queryFn: () => callRoute(signInMethodsRoutes.getOwnSignInMethods),
    enabled,
  });
}

/**
 * Asks again for what a change shows elsewhere: the methods, the session (an admin's first second
 * factor lets them act as one) and the member's own sign-in history.
 */
async function refresh(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ownSignInMethodsQueryKey }),
    queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
    queryClient.invalidateQueries({ queryKey: ownSignInsQueryKey }),
  ]);
}

/** Starts adding an authenticator app: its QR code, setup key and enrolment token. */
export function useStartTotpEnrolment() {
  return useMutation({
    mutationFn: () => callRoute(signInMethodsRoutes.startOwnTotpEnrolment),
    // The setup key is a secret: kept no longer than the page shows it.
    gcTime: 0,
  });
}

export interface NewTotp {
  readonly enrolmentToken: string;
  readonly code: string;
  readonly name: string;
}

/**
 * Adds the authenticator app once its first code is right. The member's first second factor also
 * answers their recovery codes, shown only this once.
 */
export function useAddTotp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (totp: NewTotp) => callRoute(signInMethodsRoutes.addOwnTotp, { body: totp }),
    gcTime: 0,
    onSuccess: () => refresh(queryClient),
  });
}

/**
 * Adds a passkey the browser makes now, under the member's name for it. An admin's first second
 * factor also answers their recovery codes, shown only this once. Answers null when the member
 * cancelled.
 */
export function useAddPasskey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      makePasskey(
        () => callRoute(passkeysRoutes.startOwnPasskeyRegistration),
        (response) => callRoute(passkeysRoutes.addOwnPasskey, { body: { response, name } }),
      ),
    gcTime: 0,
    onSuccess: async (added) => {
      if (added !== null) await refresh(queryClient);
    },
  });
}

export interface PasskeyRename {
  readonly secondFactorId: string;
  readonly name: string;
}

/** Renames one of the member's passkeys. */
export function useRenamePasskey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ secondFactorId, name }: PasskeyRename) =>
      callRoute(passkeysRoutes.renameOwnPasskey, { params: { secondFactorId }, body: { name } }),
    onSuccess: () => refresh(queryClient),
  });
}

/**
 * Removes one of the member's second factors, an authenticator app or a passkey; an admin's last
 * one is refused, as is a passkey that is the member's last way of signing in.
 */
export function useRemoveSecondFactor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (secondFactorId: string) =>
      callRoute(signInMethodsRoutes.removeOwnSecondFactor, { params: { secondFactorId } }),
    onSuccess: () => refresh(queryClient),
  });
}

/**
 * Makes an admin's first recovery codes, as one whose passkey came before their admin mark must
 * before acting as an admin; shown only this once. The session is asked again only once the member
 * says they saved them (`useRefreshSignInMethods`), as it then lets them act as an admin and the
 * prompt that shows the codes goes.
 */
export function useSaveRequiredRecoveryCodes() {
  return useMutation({
    mutationFn: () => callRoute(signInMethodsRoutes.regenerateOwnRecoveryCodes),
    gcTime: 0,
  });
}

/** Asks again for the methods, the session and the sign-in history, as after a change. */
export function useRefreshSignInMethods(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => refresh(queryClient);
}

/** Replaces the member's recovery codes with 10 new ones, shown only this once. */
export function useRegenerateRecoveryCodes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(signInMethodsRoutes.regenerateOwnRecoveryCodes),
    gcTime: 0,
    onSuccess: () => refresh(queryClient),
  });
}

/** Sets the member's password, which ends their other sessions. */
export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string) =>
      callRoute(signInMethodsRoutes.changeOwnPassword, { body: { password } }),
    onSuccess: async () => {
      await Promise.all([
        refresh(queryClient),
        queryClient.invalidateQueries({ queryKey: ownSessionsQueryKey }),
      ]);
    },
  });
}

/** Removes the member's password; refused while it is their only way of signing in. */
export function useRemovePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(signInMethodsRoutes.removeOwnPassword),
    onSuccess: () => refresh(queryClient),
  });
}
