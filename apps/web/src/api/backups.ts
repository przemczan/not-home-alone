import { backupsRoutes, type BackupRetention, type BackupStatus } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const backupsQueryKey = ["backups"] as const;

export const backupRetentionQueryKey = ["backup-retention"] as const;

/** Whether backups work: the last results, the kept snapshots and the free space. Admins only. */
export function useBackups() {
  return useQuery({
    queryKey: backupsQueryKey,
    queryFn: () => callRoute(backupsRoutes.getBackups),
  });
}

/** Takes a manual snapshot, answering once it is taken. Admins only. */
export function useTakeBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(backupsRoutes.takeBackup),
    onSuccess: (status: BackupStatus) => {
      queryClient.setQueryData<BackupStatus>(backupsQueryKey, status);
    },
    // A failed snapshot is recorded as the last one, with its reason: show it.
    onError: () => queryClient.invalidateQueries({ queryKey: backupsQueryKey }),
  });
}

/** How many backups of each kind are kept. Admins only. */
export function useBackupRetention() {
  return useQuery({
    queryKey: backupRetentionQueryKey,
    queryFn: () => callRoute(backupsRoutes.getBackupRetention),
  });
}

/** Changes how many are kept, from the next backup on. Admins only, with a recent sign-in. */
export function useChangeBackupRetention() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (retention: BackupRetention) =>
      callRoute(backupsRoutes.changeBackupRetention, { body: retention }),
    onSuccess: (retention: BackupRetention) => {
      queryClient.setQueryData<BackupRetention>(backupRetentionQueryKey, retention);
    },
  });
}
