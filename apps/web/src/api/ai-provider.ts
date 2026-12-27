import {
  aiProviderRoutes,
  type AiProviderChange,
  type AiProviderConnection,
  type AiProviderSettings,
  type AiProviderTest,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { auditLogQueryKey } from "./audit-log.ts";
import { callRoute } from "./client.ts";
import { justSayItQueryKey } from "./just-say-it.ts";

export const aiProviderQueryKey = ["ai-provider"] as const;

/** The family's AI provider, never its key. Admins only. */
export function useAiProvider() {
  return useQuery({
    queryKey: aiProviderQueryKey,
    queryFn: () => callRoute(aiProviderRoutes.getAiProvider),
  });
}

/** Shows the settings as they are now, and asks again for what follows from them. */
function useRememberAiProvider() {
  const queryClient = useQueryClient();
  return (settings: AiProviderSettings) => {
    queryClient.setQueryData(aiProviderQueryKey, settings);
    void queryClient.invalidateQueries({ queryKey: justSayItQueryKey });
    void queryClient.invalidateQueries({ queryKey: auditLogQueryKey });
  };
}

/** Connects a provider or changes its settings; the cache never keeps the key given. */
export function useChangeAiProvider() {
  const remember = useRememberAiProvider();
  return useMutation({
    mutationFn: (change: AiProviderChange) =>
      callRoute(aiProviderRoutes.changeAiProvider, { body: change }),
    gcTime: 0,
    onSuccess: remember,
  });
}

/** Removes the provider and its key. */
export function useRemoveAiProvider() {
  const remember = useRememberAiProvider();
  return useMutation({
    mutationFn: () => callRoute(aiProviderRoutes.removeAiProvider),
    onSuccess: () => {
      remember({ provider: null });
    },
  });
}

/**
 * Tries a connection, saved or not, with a made-up sentence. A test of the saved one may set or
 * clear what an admin must fix, so the settings are asked for again.
 */
export function useTestAiProvider() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      connection,
      signal,
    }: {
      readonly connection: AiProviderTest;
      readonly signal: AbortSignal;
    }) => callRoute(aiProviderRoutes.testAiProvider, { body: connection, signal }),
    gcTime: 0,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: aiProviderQueryKey });
      void queryClient.invalidateQueries({ queryKey: justSayItQueryKey });
    },
  });
}

/** Lists a connection's models. A mutation, as it sends the key and reaches outside the server. */
export function useListAiProviderModels() {
  return useMutation({
    mutationFn: (connection: AiProviderConnection) =>
      callRoute(aiProviderRoutes.listAiProviderModels, { body: connection }),
    gcTime: 0,
  });
}
