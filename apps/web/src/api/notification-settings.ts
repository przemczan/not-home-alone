import {
  notificationSettingsRoutes,
  type NotificationSettings,
  type QuietHours,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

/** The member's own notification settings: in-app and push per type, and quiet hours. */
export const notificationSettingsQueryKey = ["notification-settings"] as const;

/** The member's time zone, quiet hours, and in-app and push for each type they may receive. */
export function useNotificationSettings() {
  return useQuery({
    queryKey: notificationSettingsQueryKey,
    queryFn: () => callRoute(notificationSettingsRoutes.getNotificationSettings),
  });
}

/** Keeps the settings the server answered, which every change answers whole. */
function useRememberSettings() {
  const queryClient = useQueryClient();
  return (settings: NotificationSettings) => {
    queryClient.setQueryData(notificationSettingsQueryKey, settings);
  };
}

export interface TypeSettingChange {
  readonly type: string;
  readonly inApp: boolean;
  readonly push: boolean;
  readonly email: boolean;
}

/** Switches in-app, push and email on or off for one notification type. */
export function useSetNotificationTypeSetting() {
  const remember = useRememberSettings();
  return useMutation({
    mutationFn: ({ type, inApp, push, email }: TypeSettingChange) =>
      callRoute(notificationSettingsRoutes.setNotificationTypeSetting, {
        params: { type },
        body: { inApp, push, email },
      }),
    onSuccess: remember,
  });
}

/** Sets the member's quiet hours. */
export function useSetQuietHours() {
  const remember = useRememberSettings();
  return useMutation({
    mutationFn: (quietHours: QuietHours) =>
      callRoute(notificationSettingsRoutes.setQuietHours, { body: quietHours }),
    onSuccess: remember,
  });
}
