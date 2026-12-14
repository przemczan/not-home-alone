import { cn, Drawer, Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import type { Destination } from "./navigation.ts";
import { UnreadBadge, type UnreadCounts } from "./unread-counts.tsx";

interface MoreSheetProps {
  readonly open: boolean;
  /** The destinations past the bottom bar's places, and Settings for an admin. */
  readonly entries: readonly Destination[];
  readonly active: Destination | undefined;
  readonly unreadCounts: UnreadCounts;
  readonly onClose: () => void;
}

/** The bottom sheet the More tab opens (decision 0008); choosing an entry closes it. */
export function MoreSheet({ open, entries, active, unreadCounts, onClose }: MoreSheetProps) {
  const { t } = useTranslation();
  return (
    <Drawer placement="bottom" open={open} title={t("nav.more")} onClose={onClose}>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {entries.map((destination) => {
          const current = destination === active;
          return (
            <li key={destination.id}>
              <Link
                to={destination.path}
                activeOptions={{ exact: true }}
                activeProps={{}}
                aria-current={current ? "page" : undefined}
                onClick={onClose}
                className={cn(
                  "flex min-h-control-md items-center gap-3 rounded-md px-2.5 type-label no-underline",
                  "transition-colors duration-fast ease-out hover:bg-accent focus-visible:shadow-focus",
                  current
                    ? "font-semibold text-indicator hover:text-indicator"
                    : "text-foreground hover:text-foreground",
                )}
              >
                <Icon name={destination.icon} size={20} />
                <span className="min-w-0 flex-1 truncate">{t(destination.labelKey)}</span>
                <UnreadBadge count={unreadCounts.get(destination.id)} />
              </Link>
            </li>
          );
        })}
      </ul>
    </Drawer>
  );
}
