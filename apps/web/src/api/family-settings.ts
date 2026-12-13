import {
  familySettingsRoutes,
  type Family,
  type FamilySettingsChange,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";
import { sessionQueryKey } from "./session.ts";

export const familySettingsQueryKey = ["family-settings"] as const;

/** The family's name and time zone. Admins only. */
export function useFamilySettings() {
  return useQuery({
    queryKey: familySettingsQueryKey,
    queryFn: () => callRoute(familySettingsRoutes.getFamilySettings),
  });
}

/**
 * Changes the family's name and time zone; the session is read again, so the header shows the new
 * name. Admins only, with a recent sign-in.
 */
export function useChangeFamilySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: FamilySettingsChange) =>
      callRoute(familySettingsRoutes.changeFamilySettings, { body: change }),
    onSuccess: async (family: Family) => {
      queryClient.setQueryData<Family>(familySettingsQueryKey, family);
      await queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    },
  });
}
