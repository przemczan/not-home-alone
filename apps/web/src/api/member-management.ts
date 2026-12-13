import { memberManagementRoutes, type SignedInSession } from "@nothomealone/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";
import { membersQueryKey } from "./members.ts";
import { rememberSession, sessionQueryKey } from "./session.ts";

/** Makes a new set-up link for the member, invalidating their older ones. Needs a recent sign-in. */
export function useIssueMemberSetupLink(memberId: string) {
  return useMutation({
    mutationFn: () =>
      callRoute(memberManagementRoutes.issueMemberSetupLink, { params: { memberId } }),
  });
}

/** Sets a one-time password for the member, which ends their sessions. Needs a recent sign-in. */
export function useSetOneTimePassword(memberId: string) {
  return useMutation({
    mutationFn: (password: string) =>
      callRoute(memberManagementRoutes.setOneTimePassword, {
        params: { memberId },
        body: { password },
      }),
  });
}

/**
 * Marks or unmarks a Parent as admin. Needs a recent sign-in. An admin unmarking themselves is no
 * longer one, so the session is asked again too.
 */
export function useSetMemberAdmin(memberId: string, self: boolean) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (isAdmin: boolean) =>
      callRoute(memberManagementRoutes.setMemberAdmin, {
        params: { memberId },
        body: { isAdmin },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: membersQueryKey }),
        self ? queryClient.invalidateQueries({ queryKey: sessionQueryKey }) : undefined,
      ]);
    },
  });
}

/** Disables or enables the member; disabling ends their sessions. Needs a recent sign-in. */
export function useSetMemberDisabled(memberId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (disabled: boolean) =>
      callRoute(memberManagementRoutes.setMemberDisabled, {
        params: { memberId },
        body: { disabled },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: membersQueryKey }),
  });
}

/** Ends every session of the member; answers how many ended. Needs a recent sign-in. */
export function useEndMemberSessions(memberId: string) {
  return useMutation({
    mutationFn: () => callRoute(memberManagementRoutes.endMemberSessions, { params: { memberId } }),
  });
}

/**
 * Removes the member from the family. Needs a recent sign-in. The members are asked again by
 * whoever calls it, once off the member's page, which would say they are no longer there.
 */
export function useRemoveMember(memberId: string) {
  return useMutation({
    mutationFn: () => callRoute(memberManagementRoutes.removeMember, { params: { memberId } }),
  });
}

/** Deletes the member's own account, which signs this device out too. Needs a recent sign-in. */
export function useDeleteOwnAccount() {
  return useMutation({
    mutationFn: () => callRoute(memberManagementRoutes.deleteOwnAccount),
  });
}

/** Replaces the one-time password the member signed in with by their own new one. */
export function useReplaceOneTimePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string) =>
      callRoute(memberManagementRoutes.replaceOneTimePassword, { body: { password } }),
    onSuccess: (session: SignedInSession) => {
      rememberSession(queryClient, session);
    },
  });
}
