import {
  fileSettingsRoutes,
  type FileSettings,
  type FileSettingsChange,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const fileSettingsQueryKey = ["file-settings"] as const;

export const storageUseQueryKey = ["file-settings", "storage-use"] as const;

/** The file size limit, the free-space reserve and the data volume's free space. Admins only. */
export function useFileSettings() {
  return useQuery({
    queryKey: fileSettingsQueryKey,
    queryFn: () => callRoute(fileSettingsRoutes.getFileSettings),
  });
}

/** Changes both file settings; the next upload uses them. Admins only, with a recent sign-in. */
export function useChangeFileSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: FileSettingsChange) =>
      callRoute(fileSettingsRoutes.changeFileSettings, { body: change }),
    onSuccess: (settings: FileSettings) => {
      queryClient.setQueryData<FileSettings>(fileSettingsQueryKey, settings);
    },
  });
}

/** The bytes and files each module that keeps files holds, per member, largest first. Admins only. */
export function useStorageUse() {
  return useQuery({
    queryKey: storageUseQueryKey,
    queryFn: () => callRoute(fileSettingsRoutes.getStorageUse),
  });
}
