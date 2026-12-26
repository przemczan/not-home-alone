import { justSayItRoutes } from "@nothomealone/contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const justSayItQueryKey = ["just-say-it"] as const;

/** Whether the member may use "Just say it" now, and who a sentence is sent to. */
export function useJustSayIt() {
  return useQuery({
    queryKey: justSayItQueryKey,
    queryFn: () => callRoute(justSayItRoutes.getJustSayIt),
  });
}

/**
 * Asks what a sentence suggests adding; it adds nothing. Aborting the signal ends the provider's
 * call too. The cache never keeps the sentence or its suggestions.
 */
export function useSuggestFromSentence() {
  return useMutation({
    mutationFn: ({
      sentence,
      signal,
    }: {
      readonly sentence: string;
      readonly signal: AbortSignal;
    }) => callRoute(justSayItRoutes.suggestFromSentence, { body: { sentence }, signal }),
    gcTime: 0,
  });
}
