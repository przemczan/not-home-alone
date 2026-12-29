import { webhooksRoutes, type Webhook } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { auditLogQueryKey } from "./audit-log.ts";
import { callRoute } from "./client.ts";
import { locationConnectionsQueryKey } from "./location.ts";

export const webhooksQueryKey = ["webhooks"] as const;
const webhookListQueryKey = [...webhooksQueryKey, "list"] as const;

/** How often an open page reads how its webhooks are doing: no live event tells of a delivery. */
const WEBHOOKS_INTERVAL_MS = 15_000;

/** What an admin fills in for a webhook, each given whole. */
export type WebhookFields = Pick<Webhook, "name" | "address" | "inHomeNetwork" | "events">;

/** The family's webhooks and how each is doing; not asked for while `enabled` is false. Admins only. */
export function useWebhooks({ enabled }: { readonly enabled: boolean }) {
  return useQuery({
    queryKey: webhookListQueryKey,
    queryFn: () => callRoute(webhooksRoutes.listWebhooks),
    refetchInterval: WEBHOOKS_INTERVAL_MS,
    enabled,
  });
}

/** A webhook's last deliveries, tests included, the newest event first. */
export function useWebhookDeliveries(webhookId: string) {
  return useQuery({
    queryKey: [...webhooksQueryKey, webhookId, "deliveries"],
    queryFn: () => callRoute(webhooksRoutes.listWebhookDeliveries, { params: { webhookId } }),
    refetchInterval: WEBHOOKS_INTERVAL_MS,
  });
}

/**
 * Asks again for the webhooks with their deliveries, the audit log and what connections know of
 * members.
 * Never awaited: a secret just made shows at once, however long the lists take.
 */
function useRefreshWebhooks() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: webhooksQueryKey });
    void queryClient.invalidateQueries({ queryKey: auditLogQueryKey });
    void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
  };
}

/** Makes a webhook; answers its signing secret this once, so the cache never keeps it. */
export function useCreateWebhook() {
  return useMutation({
    mutationFn: (fields: WebhookFields) =>
      callRoute(webhooksRoutes.createWebhook, { body: fields }),
    gcTime: 0,
    onSettled: useRefreshWebhooks(),
  });
}

/** Changes a webhook, switches it on or off, or says that one to set up again is fine. */
export function useChangeWebhook(webhookId: string) {
  return useMutation({
    mutationFn: (
      change: Partial<WebhookFields> & { readonly on?: boolean; readonly setUpAgain?: false },
    ) => callRoute(webhooksRoutes.changeWebhook, { params: { webhookId }, body: change }),
    onSettled: useRefreshWebhooks(),
  });
}

/** Gives a webhook a new signing secret, answered this once; the old one signs too for a day. */
export function useReplaceWebhookSecret(webhookId: string) {
  return useMutation({
    mutationFn: () => callRoute(webhooksRoutes.replaceWebhookSecret, { params: { webhookId } }),
    gcTime: 0,
    onSettled: useRefreshWebhooks(),
  });
}

/** Sends a test once, now, and answers how it went. */
export function useTestWebhook(webhookId: string) {
  return useMutation({
    mutationFn: () => callRoute(webhooksRoutes.testWebhook, { params: { webhookId } }),
    onSettled: useRefreshWebhooks(),
  });
}

/** Ends a webhook for good. */
export function useEndWebhook(webhookId: string) {
  return useMutation({
    mutationFn: () => callRoute(webhooksRoutes.endWebhook, { params: { webhookId } }),
    onSettled: useRefreshWebhooks(),
  });
}
