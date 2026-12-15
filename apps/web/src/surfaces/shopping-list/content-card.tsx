import { Card, ErrorState, LoadingState } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * A row of a ContentCard's list: a hairline between rows, and the first and last rows' corners
 * following the card's, so a hover, highlight or focus fill never paints over them. The card has
 * no `overflow: hidden`, which would clip the focus rings (docs/design-system/spec.md › Interaction
 * states). An element filling the row takes `rounded-inherit` for the same corners.
 */
export const rowClasses =
  "min-h-row border-t border-solid border-border first:rounded-t-inherit first:border-t-0 last:rounded-b-inherit";

/** A row the whole of which is clickable, such as a link: the shared hover, pointer and inset focus. */
export const clickableRowClasses =
  "cursor-pointer rounded-inherit hover:bg-accent focus-ring-inset";

/**
 * The card a screen's content sits in, edge to edge: its rows, or the empty, loading or error
 * state in their place, so nothing jumps when the data arrives. Its body passes the card's corners
 * on to the rows.
 */
export function ContentCard({ children }: { readonly children: ReactNode }) {
  return (
    <Card padding="none" bodyClassName="rounded-inherit">
      {children}
    </Card>
  );
}

/** The rows of a ContentCard, as a list named by its heading. */
export function RowList({
  labelledBy,
  ordered = false,
  children,
}: {
  readonly labelledBy: string;
  /** True when the order is what the list says, such as the category order. */
  readonly ordered?: boolean;
  readonly children: ReactNode;
}) {
  const List = ordered ? "ol" : "ul";
  return (
    <List aria-labelledby={labelledBy} className="m-0 flex list-none flex-col rounded-inherit p-0">
      {children}
    </List>
  );
}

/** Skeleton rows while a ContentCard's content loads, saying so after 10 seconds. */
export function LoadingRows({ label, rows }: { readonly label: string; readonly rows?: number }) {
  const { t } = useTranslation("shopping-list");
  return (
    <LoadingState
      label={label}
      slowMessage={t("states.slow")}
      {...(rows === undefined ? {} : { rows })}
    />
  );
}

/** What a ContentCard shows when its content failed to load, with "Try again". */
export function LoadFailed({
  title,
  retrying,
  onRetry,
}: {
  readonly title: string;
  readonly retrying: boolean;
  readonly onRetry: () => void;
}) {
  const { t } = useTranslation("shopping-list");
  return (
    <div className="p-4">
      <ErrorState
        title={title}
        retryLabel={t("states.tryAgain")}
        retrying={retrying}
        onRetry={onRetry}
      />
    </div>
  );
}
