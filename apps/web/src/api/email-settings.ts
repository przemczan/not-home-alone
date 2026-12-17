import {
  emailSettingsRoutes,
  type EmailSettings,
  type EmailSettingsChange,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const emailSettingsQueryKey = ["email-settings"] as const;

/** The mail server the instance sends email through, never its password; null while email is off. Admins only. */
export function useEmailSettings() {
  return useQuery({
    queryKey: emailSettingsQueryKey,
    queryFn: () => callRoute(emailSettingsRoutes.getEmailSettings),
  });
}

/** Sets the mail server, or turns email off with `mailServer: null`. Admins only, with a recent sign-in. */
export function useChangeEmailSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: EmailSettingsChange) =>
      callRoute(emailSettingsRoutes.changeEmailSettings, { body: change }),
    onSuccess: (settings: EmailSettings) => {
      queryClient.setQueryData<EmailSettings>(emailSettingsQueryKey, settings);
    },
  });
}

/** Sends a test email through the saved mail server, answering once the mail server took it. Admins only. */
export function useSendTestEmail() {
  return useMutation({
    mutationFn: (to: string) => callRoute(emailSettingsRoutes.sendTestEmail, { body: { to } }),
  });
}
