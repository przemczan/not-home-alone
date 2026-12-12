import { breakpointQueries } from "@nothomealone/design-system";
import { useCallback, useSyncExternalStore } from "react";

/** Where the side bar replaces the bottom bar: Tailwind's `md`. */
export const SIDE_BAR_QUERY = breakpointQueries.md;

/** Whether the page matches a media query now; it re-renders as the match changes. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => {
        list.removeEventListener("change", onChange);
      };
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
