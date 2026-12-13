import { auditLogRoutes, type AuditLogFilter, type AuditPage } from "@nothomealone/contracts";
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

/** The filters of the audit log, without the cursor, which the pages carry themselves. */
export type AuditLogFilters = Omit<AuditLogFilter, "cursor">;

export const auditLogQueryKey = ["audit-log"] as const;
export const ownSignInsQueryKey = ["own-sign-ins"] as const;

/** The entries of every page loaded so far, newest first. */
export function entriesOf(data: InfiniteData<AuditPage> | undefined): AuditPage["entries"] {
  return data?.pages.flatMap((page) => page.entries) ?? [];
}

/** The audit log with filters, newest first; each next page is older. Admins only. */
export function useAuditLog(filters: AuditLogFilters) {
  return useInfiniteQuery({
    queryKey: [...auditLogQueryKey, filters],
    queryFn: ({ pageParam }) =>
      callRoute(auditLogRoutes.listAuditLog, {
        query: pageParam === undefined ? filters : { ...filters, cursor: pageParam },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** The member's own sign-ins, failed sign-ins and sign-outs, newest first. */
export function useOwnSignIns() {
  return useInfiniteQuery({
    queryKey: ownSignInsQueryKey,
    queryFn: ({ pageParam }) =>
      callRoute(auditLogRoutes.listOwnSignIns, {
        query: pageParam === undefined ? {} : { cursor: pageParam },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}
