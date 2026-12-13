import { notificationsRoutes, type NotificationPage } from "@nothomealone/contracts";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { callRoute } from "./client.ts";

/** Every notification query: the list and the unread count, which a change makes out of date together. */
export const notificationsQueryKey = ["notifications"] as const;
export const notificationListQueryKey = [...notificationsQueryKey, "list"] as const;
export const unreadNotificationCountQueryKey = [...notificationsQueryKey, "unread-count"] as const;

/** The notifications of every page loaded so far, newest first. */
export function notificationsOf(
  data: InfiniteData<NotificationPage> | undefined,
): NotificationPage["notifications"] {
  return data?.pages.flatMap((page) => page.notifications) ?? [];
}

/** The member's notifications, newest first; each next page is older. */
export function useNotifications() {
  return useInfiniteQuery({
    queryKey: notificationListQueryKey,
    queryFn: ({ pageParam }) =>
      callRoute(notificationsRoutes.listNotifications, {
        query: pageParam === undefined ? {} : { cursor: pageParam },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** How many of the member's notifications are unread. */
export function useUnreadNotificationCount() {
  return useQuery({
    queryKey: unreadNotificationCountQueryKey,
    queryFn: async () => (await callRoute(notificationsRoutes.countUnreadNotifications)).count,
  });
}

/** Marks one of the member's notifications read. */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: string) =>
      callRoute(notificationsRoutes.markNotificationRead, { params: { notificationId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
    },
  });
}

/**
 * Marks every notification sent at or before `until` read: the newest one shown, so one that
 * arrives meanwhile isn't marked read unseen.
 */
export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (until: string) =>
      callRoute(notificationsRoutes.markAllNotificationsRead, { body: { until } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
    },
  });
}
