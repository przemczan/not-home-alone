import {
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  type IconName,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { commonErrorKey } from "./errors.ts";
import type { TodayCardModule } from "./surfaces.ts";

/** What a Today card shows: its rows, or why it has none. */
export type TodayCardState = "loading" | "error" | "empty" | "ready";

/** The part of a query a Today card's state is told from, besides whether it has data. */
interface CardQuery {
  readonly isError: boolean;
}

/**
 * A card's state from its query: the data it has wins over a failed refetch, as the module's own
 * pages keep showing what they have; with neither, it is still loading.
 */
export function todayCardState(
  query: CardQuery,
  hasData: boolean,
  isEmpty: boolean,
): TodayCardState {
  if (hasData) return isEmpty ? "empty" : "ready";
  if (query.isError) return "error";
  return "loading";
}

interface TodayCardFrameProps {
  /** The module the card is of, as the Today page gives it. */
  readonly module: TodayCardModule;
  /** The card's heading, such as "Today's events". */
  readonly title: string;
  readonly state: TodayCardState;
  /** The error the card's query failed with, for its words. */
  readonly error?: unknown;
  /** Loads the card's queries again, from "Try again". */
  readonly onRetry: () => void;
  readonly retrying?: boolean;
  /** What the empty state says, such as "Nothing on today". */
  readonly emptyTitle: string;
  readonly emptyIcon?: IconName;
  /** A line under the empty state's title, such as what to do about it. */
  readonly emptyDescription?: string;
  /** A button under the empty state, such as a way to start. */
  readonly emptyAction?: ReactNode;
  /** A line under the header while there is something to say, such as the calendar's zone. */
  readonly note?: ReactNode;
  /** A link at the foot of a ready card, such as "3 more" or "Show all". */
  readonly footer?: { readonly label: string; readonly href: string } | undefined;
  /** The card's rows, shown when it is ready. */
  readonly children?: ReactNode;
}

/**
 * A module's card on Today (docs/modules/spec.md#today-cards): a header with the module's icon and
 * the card's heading, linking to the module, then its rows, or its loading, error or empty state,
 * and an optional footer link.
 */
export function TodayCardFrame({
  module,
  title,
  state,
  error,
  onRetry,
  retrying = false,
  emptyTitle,
  emptyIcon = module.icon,
  emptyDescription,
  emptyAction,
  note,
  footer,
  children,
}: TodayCardFrameProps) {
  const { t } = useTranslation();
  return (
    <Card padding="none" className="h-full">
      <h2 className="m-0 border-b border-solid border-border">
        <Link
          to={module.path}
          className="flex min-h-row items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent focus-ring-inset"
        >
          <span className="grid size-8 flex-none place-items-center rounded-md bg-brand-subtle text-brand-subtle-foreground">
            <Icon name={module.icon} size={16} />
          </span>
          <span className="min-w-0 flex-1 truncate type-card-title">{title}</span>
          <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
        </Link>
      </h2>
      {note === undefined || state === "loading" || state === "error" ? null : (
        <p className="m-0 px-4 pt-3 type-body-sm text-muted-foreground">{note}</p>
      )}
      {state === "loading" ? (
        <LoadingState
          label={t("home.card.loading", { name: title })}
          slowMessage={t("settings.states.slow")}
          rows={2}
        />
      ) : state === "error" ? (
        <ErrorState
          title={t("home.card.loadFailed", { name: title })}
          description={t(commonErrorKey(error))}
          retryLabel={t("settings.states.tryAgain")}
          retrying={retrying}
          onRetry={onRetry}
        />
      ) : state === "empty" ? (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
          compact
        />
      ) : (
        children
      )}
      {state === "ready" && footer !== undefined ? (
        // A whole row, as the header's, so the link is a full touch target.
        <Link
          to={footer.href}
          className="flex min-h-control-md items-center gap-2 border-t border-solid border-border px-4 type-label text-muted-foreground no-underline hover:bg-accent hover:text-foreground focus-ring-inset"
        >
          <span className="min-w-0 flex-1 truncate">{footer.label}</span>
          <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
        </Link>
      ) : null}
    </Card>
  );
}

/** A Today card's rows, as a list named for screen readers. */
export function TodayCardList({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col p-0">
      {children}
    </ul>
  );
}

interface TodayCardRowProps {
  /** Where the row opens: the item, or the module's page of it. */
  readonly href: string;
  readonly title: ReactNode;
  /** The line under the title, such as when it is due. */
  readonly subLine?: ReactNode;
  /** Before the title, such as a member's colour dot. */
  readonly leading?: ReactNode;
  /** After the title, such as an unread count. */
  readonly trailing?: ReactNode;
}

/**
 * One item on a Today card, the whole row its link: what leads it, the title with a line under it,
 * what trails it and a chevron, as the calendar's day and birthday lists draw their rows.
 */
export function TodayCardRow({ href, title, subLine, leading, trailing }: TodayCardRowProps) {
  return (
    <li className="border-t border-solid border-border first:border-t-0">
      <Link
        // The href, which may keep a query such as an occurrence's `?at=`, wins over `to`.
        to={href}
        href={href}
        className="flex min-h-row items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent focus-ring-inset"
      >
        {leading}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="type-body font-semibold wrap-anywhere">{title}</span>
          {subLine === undefined ? null : (
            <>
              {" "}
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-subtle-foreground">
                {subLine}
              </span>
            </>
          )}
        </span>
        {trailing}
        <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
      </Link>
    </li>
  );
}
