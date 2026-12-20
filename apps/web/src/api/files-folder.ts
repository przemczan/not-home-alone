import { filesFolderRoutes, type FilesFolder } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const filesFolderQueryKey = ["file-settings", "folder"] as const;

/** The files folder in use, the one chosen for the next start and the last start's problem. Admins only. */
export function useFilesFolder() {
  return useQuery({
    queryKey: filesFolderQueryKey,
    queryFn: () => callRoute(filesFolderRoutes.getFilesFolder),
  });
}

/** Chooses the folder the next start moves the files to. Admins only, with a recent sign-in. */
export function useChangeFilesFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (folder: string) =>
      callRoute(filesFolderRoutes.changeFilesFolder, { body: { folder } }),
    onSuccess: (filesFolder: FilesFolder) => {
      queryClient.setQueryData<FilesFolder>(filesFolderQueryKey, filesFolder);
    },
  });
}

/**
 * Moves the files back to the data folder at the next start, or cancels a pending move. Admins
 * only, with a recent sign-in.
 */
export function useMoveToDataFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(filesFolderRoutes.useDataFolder),
    onSuccess: (filesFolder: FilesFolder) => {
      queryClient.setQueryData<FilesFolder>(filesFolderQueryKey, filesFolder);
    },
  });
}

/** The names of a folder's subfolders on the server, for the files folder field. Admins only. */
export async function listFolderSuggestions(path: string) {
  const { folders, truncated } = await callRoute(filesFolderRoutes.listFolderSuggestions, {
    query: { path },
  });
  return { folders, truncated };
}
