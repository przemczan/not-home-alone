import { justSayItRoutes, problemTypes, type SentTo } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiProblem, callRoute } from "./client.ts";

export const justSayItQueryKey = ["just-say-it"] as const;

/** How often it is read again while an admin is needed: no live event tells once they are done. */
const NEEDS_ADMIN_INTERVAL_MS = 60_000;

/** The problems that show what the page knows of the provider is out of date. */
const outOfDateProblems: ReadonlySet<string> = new Set([
  problemTypes.aiProviderOff,
  problemTypes.aiProviderChanged,
  problemTypes.aiProviderNeedsAdmin,
]);

/** Whether the member may use "Just say it" now, and who a sentence is sent to. */
export function useJustSayIt() {
  return useQuery({
    queryKey: justSayItQueryKey,
    queryFn: () => callRoute(justSayItRoutes.getJustSayIt),
    refetchInterval: ({ state }) =>
      state.data?.needsAdmin === true ? NEEDS_ADMIN_INTERVAL_MS : false,
  });
}

/**
 * Asks what a sentence suggests adding; it adds nothing. The sentence goes only to `sentTo`, whom
 * the member was told of. Aborting the signal ends the provider's call too. The cache never keeps
 * the sentence or its suggestions.
 */
export function useSuggestFromSentence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sentence,
      sentTo,
      signal,
    }: {
      readonly sentence: string;
      readonly sentTo: SentTo;
      readonly signal: AbortSignal;
    }) => callRoute(justSayItRoutes.suggestFromSentence, { body: { sentence, sentTo }, signal }),
    // Awaited, so the failure shows beside who reads a sentence now.
    onError: async (error) => {
      if (error instanceof ApiProblem && outOfDateProblems.has(error.problem.type)) {
        await queryClient.invalidateQueries({ queryKey: justSayItQueryKey });
      }
    },
    gcTime: 0,
  });
}
