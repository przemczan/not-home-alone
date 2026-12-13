import {
  invitationsRoutes,
  type InvitationLifetimeInDays,
  type Role,
  type SignedInSession,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";
import { rememberSession } from "./session.ts";

export const invitationsQueryKey = ["invitations"] as const;

/** The open invitations, newest first. Admins only. */
export function useInvitations() {
  return useQuery({
    queryKey: invitationsQueryKey,
    queryFn: () => callRoute(invitationsRoutes.listInvitations),
  });
}

export interface NewInvitation {
  readonly role: Role;
  readonly lifetimeInDays: InvitationLifetimeInDays;
}

/** Makes an invitation; answers its link, shown only this once. Needs a recent sign-in. */
export function useCreateInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitation: NewInvitation) =>
      callRoute(invitationsRoutes.createInvitation, { body: invitation }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitationsQueryKey }),
  });
}

/** Revokes an open invitation, so its link stops working. Needs a recent sign-in. */
export function useRevokeInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      callRoute(invitationsRoutes.revokeInvitation, { params: { invitationId } }),
    // Gone either way: revoked now, or used, revoked or expired meanwhile (not-found).
    onSettled: () => queryClient.invalidateQueries({ queryKey: invitationsQueryKey }),
  });
}

/** The role an invitation joins with, without using it. */
export function useInvitation(token: string) {
  return useQuery({
    queryKey: ["invitation", token],
    queryFn: () => callRoute(invitationsRoutes.inspectInvitation, { body: { token } }),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}

export interface Acceptance {
  readonly token: string;
  readonly username: string;
  readonly displayName: string;
  readonly password: string;
}

/** Uses an invitation, which signs the new member in. */
export function useAcceptInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (acceptance: Acceptance) =>
      callRoute(invitationsRoutes.acceptInvitation, { body: acceptance }),
    onSuccess: (session: SignedInSession) => {
      rememberSession(queryClient, session);
    },
  });
}
