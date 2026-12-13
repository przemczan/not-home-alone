import {
  memberPermissionsRoutes,
  type MemberPermissions,
  type Permission,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const memberPermissionsQueryKey = (memberId: string) =>
  ["member-permissions", memberId] as const;

/**
 * The member's permission on each module, with their role's default: a Parent reads a Child's,
 * an admin anyone else's.
 */
export function useMemberPermissions(memberId: string) {
  return useQuery({
    queryKey: memberPermissionsQueryKey(memberId),
    queryFn: () =>
      callRoute(memberPermissionsRoutes.getMemberPermissions, { params: { memberId } }),
  });
}

/** The new permission of each module to change, by its key; the others keep theirs. */
export type PermissionChanges = Readonly<Record<string, Permission>>;

/** Sets the member's permission on the modules given, at once. Needs a recent sign-in. */
export function useSetMemberPermissions(memberId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (permissions: PermissionChanges) =>
      callRoute(memberPermissionsRoutes.setMemberPermissions, {
        params: { memberId },
        body: { permissions },
      }),
    // The answer is every module's permission as it is now.
    onSuccess: (answer: MemberPermissions) => {
      queryClient.setQueryData(memberPermissionsQueryKey(memberId), answer);
    },
  });
}
