import { problemTypes } from "@nothomealone/contracts";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { sessionQueryKey } from "../api/session.ts";
import { problemTypeOf } from "./errors.ts";

/** A session that ended on the server shows as soon as a request says so, and leads to sign-in. */
function onError(error: unknown): void {
  if (problemTypeOf(error) !== problemTypes.signInRequired) return;
  void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: { queries: { refetchOnWindowFocus: false } },
});
