import {
  securitySettingsRoutes,
  sessionLifetimesRoutes,
  type SecuritySettings,
  type SessionLifetimes,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { auditLogQueryKey } from "./audit-log.ts";
import { callRoute } from "./client.ts";

export const securitySettingsQueryKey = ["security-settings"] as const;

/** The audit log's retention and the per-address limits on failed sign-ins. Admins only. */
export function useSecuritySettings() {
  return useQuery({
    queryKey: securitySettingsQueryKey,
    queryFn: () => callRoute(securitySettingsRoutes.getSecuritySettings),
  });
}

/**
 * Changes the security settings, all of them at once: a page that changes some sends the others
 * as they are. Admins only, with a recent sign-in.
 */
export function useChangeSecuritySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: SecuritySettings) =>
      callRoute(securitySettingsRoutes.changeSecuritySettings, { body: settings }),
    onSuccess: (settings: SecuritySettings) => {
      queryClient.setQueryData<SecuritySettings>(securitySettingsQueryKey, settings);
      // The change is an audit entry of its own, and a shorter retention deletes older ones.
      void queryClient.invalidateQueries({ queryKey: auditLogQueryKey });
    },
  });
}

export const sessionLifetimesQueryKey = ["session-lifetimes"] as const;

/** How long sessions last on members' own devices and on shared ones, in minutes. Admins only. */
export function useSessionLifetimes() {
  return useQuery({
    queryKey: sessionLifetimesQueryKey,
    queryFn: () => callRoute(sessionLifetimesRoutes.getSessionLifetimes),
  });
}

/** Changes all four session lifetimes at once. Admins only, with a recent sign-in. */
export function useChangeSessionLifetimes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (lifetimes: SessionLifetimes) =>
      callRoute(sessionLifetimesRoutes.changeSessionLifetimes, { body: lifetimes }),
    onSuccess: (lifetimes: SessionLifetimes) => {
      queryClient.setQueryData<SessionLifetimes>(sessionLifetimesQueryKey, lifetimes);
      void queryClient.invalidateQueries({ queryKey: auditLogQueryKey });
    },
  });
}
