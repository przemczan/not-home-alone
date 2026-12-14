import { Badge } from "@nothomealone/design-system";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Destination } from "./navigation.ts";
import { shownCount } from "./shown-count.ts";

/** Each destination's unread count by its id, only where it is above 0. */
export type UnreadCounts = ReadonlyMap<string, number>;

/** Reads the unread count of every destination that counts any (a surface's `unreadCount`). */
export function useUnreadCounts(destinations: readonly Destination[]): UnreadCounts {
  const counting = destinations.flatMap(({ id, unreadCount }) =>
    unreadCount === undefined ? [] : [{ id, query: unreadCount }],
  );
  return useQueries({
    queries: counting.map(({ query }) => ({ queryKey: query.queryKey, queryFn: query.queryFn })),
    combine: (results) =>
      new Map(
        results.flatMap((result, index) => {
          const id = counting[index]?.id;
          return id !== undefined && result.data !== undefined && result.data > 0
            ? [[id, result.data] as const]
            : [];
        }),
      ),
  });
}

/**
 * The badge slot of a navigation entry: its unread count in the accent, "99+" above 99, as the
 * bell's; nothing without one. Screen readers hear the whole count.
 */
export function UnreadBadge({ count }: { readonly count: number | undefined }) {
  const { t } = useTranslation();
  if (count === undefined) return null;
  return (
    <Badge tone="accent" size="sm" mono>
      <span aria-hidden="true">{shownCount(count)}</span>
      <span className="sr-only">{t("nav.unread", { count })}</span>
    </Badge>
  );
}
