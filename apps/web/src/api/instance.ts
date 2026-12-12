import { platformRoutes } from "@nothomealone/contracts";
import { useQuery } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const instanceQueryKey = ["instance"] as const;

export function useInstance() {
  return useQuery({
    queryKey: instanceQueryKey,
    queryFn: () => callRoute(platformRoutes.instance),
    staleTime: Infinity,
  });
}
