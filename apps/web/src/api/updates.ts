import {
  updatesRoutes,
  type Updates,
  type UpdateSettings,
  type UpdatesOverview,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ApiProblem, callRoute, ServerUnreachable } from "./client.ts";

export const updatesQueryKey = ["updates"] as const;
export const updateSettingsQueryKey = ["update-settings"] as const;
export const updateRunQueryKey = ["update-run"] as const;

/** How often a run is asked after, in ms, while it runs. */
export const UPDATE_RUN_POLL_INTERVAL = 2000;

/** How long the server may stay away while a run restarts it, in ms, before the page gives up. */
export const UPDATE_RUN_RESTART_LIMIT = 10 * 60 * 1000;

/** The release running, the latest release, the check and the last run. Admins only. */
export function useUpdates() {
  return useQuery({
    queryKey: updatesQueryKey,
    queryFn: () => callRoute(updatesRoutes.getUpdates),
  });
}

/** Asks GitHub for the latest release now; a failed check answers the overview with its failure. */
export function useCheckForUpdates() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(updatesRoutes.checkForUpdates),
    onSuccess: (overview: UpdatesOverview) => {
      queryClient.setQueryData<UpdatesOverview>(updatesQueryKey, overview);
    },
  });
}

/**
 * In git mode, switches the branch updates build; it needs a recent sign-in, which the client asks
 * for. Nothing installs: the overview it answers shows the new branch's latest commit to Update to.
 */
export function useSwitchUpdateBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (branch: string) =>
      callRoute(updatesRoutes.switchUpdateBranch, { body: { branch } }),
    onSuccess: (overview: UpdatesOverview) => {
      queryClient.setQueryData<UpdatesOverview>(updatesQueryKey, overview);
    },
  });
}

/** Whether betas count as releases. Admins only. */
export function useUpdateSettings() {
  return useQuery({
    queryKey: updateSettingsQueryKey,
    queryFn: () => callRoute(updatesRoutes.getUpdateSettings),
  });
}

/**
 * Saves whether betas count. The server checks for a release again before it answers, so the
 * overview is loaded again to show the latest release the setting now gives.
 */
export function useChangeUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: UpdateSettings) =>
      callRoute(updatesRoutes.changeUpdateSettings, { body: settings }),
    onSuccess: (settings: UpdateSettings) => {
      queryClient.setQueryData<UpdateSettings>(updateSettingsQueryKey, settings);
      return queryClient.invalidateQueries({ queryKey: updatesQueryKey });
    },
  });
}

/** A run as the page follows it: the last answer, and since when the server hasn't answered. */
export interface FollowedRun {
  /** The last answer; null when the server went away before the first. */
  readonly updates: Updates | null;
  /** When the server stopped answering, by `Date.now()`, while it restarts; null while it answers. */
  readonly unreachableSince: number | null;
}

/** The server went away while a run restarted it, and hasn't come back within the limit. */
export class UpdateRunLost extends Error {
  constructor() {
    super("The server didn't come back after the update.");
    this.name = "UpdateRunLost";
  }
}

/**
 * Installs a release, answering once the run has started; it needs a recent sign-in, which the
 * client asks for. The run is followed from its first answer by `useUpdateRun`.
 */
export function useInstallUpdate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (version: string) => callRoute(updatesRoutes.installUpdate, { body: { version } }),
    onSuccess: (updates: Updates) => {
      queryClient.setQueryData<FollowedRun>(updateRunQueryKey, {
        updates,
        unreachableSince: null,
      });
    },
    // A run already going, or a release the check has since passed: show what the server has.
    onError: () => queryClient.invalidateQueries({ queryKey: updatesQueryKey }),
  });
}

/** The server restarting: no answer at all, or the proxy in front of it answering for it. */
function isRestarting(error: unknown): boolean {
  if (error instanceof ServerUnreachable) return true;
  return error instanceof ApiProblem && (error.status === 502 || error.status === 503);
}

function isRunning(followed: FollowedRun | undefined): boolean {
  if (followed === undefined || followed.unreachableSince !== null) return true;
  return followed.updates?.run?.state === "running";
}

async function pollRun(queryClient: QueryClient): Promise<FollowedRun> {
  const previous = queryClient.getQueryData<FollowedRun>(updateRunQueryKey);
  let updates: Updates;
  try {
    updates = await callRoute(updatesRoutes.getUpdateRun);
  } catch (error) {
    if (!isRestarting(error)) throw error;
    const unreachableSince = previous?.unreachableSince ?? Date.now();
    if (Date.now() - unreachableSince > UPDATE_RUN_RESTART_LIMIT) throw new UpdateRunLost();
    return { updates: previous?.updates ?? null, unreachableSince };
  }
  // The run ended: the overview now has another version running, or the run's result.
  if (isRunning(previous) && updates.run?.state !== "running") {
    void queryClient.invalidateQueries({ queryKey: updatesQueryKey });
  }
  return { updates, unreachableSince: null };
}

/**
 * Follows the last update run while `polling`: every 2 seconds while it runs, through the restart,
 * when the server answers nothing or a 502 or 503, for up to 10 minutes. Once it ends, the
 * overview is loaded again.
 */
export function useUpdateRun({ polling }: { readonly polling: boolean }) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: updateRunQueryKey,
    queryFn: () => pollRun(queryClient),
    enabled: polling,
    // The install's own answer is the first; the next poll is due an interval later.
    staleTime: UPDATE_RUN_POLL_INTERVAL,
    retry: false,
    refetchInterval: (query) =>
      query.state.status !== "error" && isRunning(query.state.data)
        ? UPDATE_RUN_POLL_INTERVAL
        : false,
    refetchIntervalInBackground: true,
  });
}
