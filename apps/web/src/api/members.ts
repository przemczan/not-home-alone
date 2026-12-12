import { accountsRoutes, type Role } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const membersQueryKey = ["members"] as const;

/** The family's members. */
export function useMembers() {
  return useQuery({
    queryKey: membersQueryKey,
    queryFn: () => callRoute(accountsRoutes.listMembers),
  });
}

export interface NewMember {
  readonly username: string;
  readonly displayName: string;
  readonly role: Role;
}

/** Adds a member directly; answers their one-time set-up link. Needs a recent sign-in. */
export function useAddMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (member: NewMember) => callRoute(accountsRoutes.addMember, { body: member }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: membersQueryKey }),
  });
}
