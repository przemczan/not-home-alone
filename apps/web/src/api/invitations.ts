import {
  invitationsRoutes,
  passkeysRoutes,
  type InvitationLifetimeInDays,
  type Role,
  type SignedInSession,
} from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";
import { makePasskey } from "./passkey-ceremony.ts";
import { rememberSession } from "./session.ts";

export const invitationsQueryKey = ["invitations"] as const;

/** The open invitations, newest first. Admins only: `enabled` false for anyone else. */
export function useInvitations(enabled = true) {
  return useQuery({
    queryKey: invitationsQueryKey,
    queryFn: () => callRoute(invitationsRoutes.listInvitations),
    enabled,
  });
}

export interface NewInvitation {
  readonly role: Role;
  readonly lifetimeInDays: InvitationLifetimeInDays;
  /** Where its link is emailed, when a mail server is set. */
  readonly email?: string;
  /** The language of its email; the instance's default when left out. */
  readonly language?: Language;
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

/**
 * Emails an open invitation again with a new link, which the answer holds: the old link stops
 * working. Needs a recent sign-in.
 */
export function useSendInvitationEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      callRoute(invitationsRoutes.sendInvitationEmail, { params: { invitationId } }),
    // A new link either way it went, or gone meanwhile (not-found).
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

export interface Joining {
  readonly token: string;
  readonly username: string;
  readonly displayName: string;
}

export interface Acceptance extends Joining {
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

/**
 * Joins with a passkey instead of a password: the browser makes it for the names given, and the
 * invitation is used with it, which signs the new member in. Answers null when the member
 * cancelled.
 */
export function useJoinWithPasskey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (joining: Joining) =>
      makePasskey(
        () => callRoute(passkeysRoutes.startJoinPasskey, { body: joining }),
        (response) =>
          callRoute(invitationsRoutes.acceptInvitation, {
            body: { ...joining, passkey: { response } },
          }),
      ),
    onSuccess: (session: SignedInSession | null) => {
      if (session !== null) rememberSession(queryClient, session);
    },
  });
}
