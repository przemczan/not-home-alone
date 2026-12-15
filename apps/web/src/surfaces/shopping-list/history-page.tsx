import type { ShoppingSuggestion } from "@nothomealone/contracts";
import {
  Alert,
  cn,
  EmptyState,
  Icon,
  IconButton,
  PageHeader,
  PageLayout,
  Section,
  type IconName,
} from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useRemoveHistoryEntry,
  useShoppingSuggestions,
  useStarFavourite,
  useUnstarFavourite,
} from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { BackLink } from "./back-link.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { ContentCard, LoadFailed, LoadingRows, rowClasses, RowList } from "./content-card.tsx";
import { DroppedChangesNotice } from "./dropped-changes-notice.tsx";
import { NeedsConnection } from "./needs-connection.tsx";
import { OfflineBanner } from "./offline-banner.tsx";
import { useCanEdit } from "./use-can-edit.ts";

/**
 * The family's favourites, then its history: what was bought on shared lists, how often and when
 * last. A member who may edit stars and unstars names, and removes history entries after a
 * confirmation, while online. Not live: it shows what the server had when the screen opened.
 */
export function HistoryPage() {
  const { t, i18n } = useTranslation("shopping-list");
  const suggestions = useShoppingSuggestions();
  const canEdit = useCanEdit();
  const online = useOnline();
  const star = useStarFavourite();
  const unstar = useUnstarFavourite();
  const [removing, setRemoving] = useState<ShoppingSuggestion | undefined>(undefined);
  const all = suggestions.data?.suggestions ?? [];
  const favourites = all.filter((suggestion) => suggestion.favourite);
  const history = all.filter((suggestion) => suggestion.historyId !== null);
  const busy = star.isPending || unstar.isPending;
  const failed = star.error ?? unstar.error;
  const day = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });

  function toggleFavourite(suggestion: ShoppingSuggestion) {
    star.reset();
    unstar.reset();
    if (suggestion.favouriteId === null) star.mutate(suggestion.name);
    else unstar.mutate(suggestion.favouriteId);
  }

  function favouriteButton(suggestion: ShoppingSuggestion) {
    const starred = suggestion.favouriteId !== null;
    return (
      <RowButton
        icon={starred ? "star-off" : "star"}
        label={t(starred ? "favourites.unstarNamed" : "favourites.starNamed", {
          name: suggestion.name,
        })}
        offline={!online}
        disabled={busy}
        onClick={() => {
          toggleFavourite(suggestion);
        }}
      />
    );
  }

  return (
    <PageLayout
      header={
        <PageHeader
          eyebrow={<BackLink />}
          title={t("history.title")}
          description={t("history.description")}
        />
      }
    >
      <OfflineBanner />
      <DroppedChangesNotice />
      {failed === null ? null : (
        <Alert tone="danger">{t(commonErrorKey(failed), { ns: "common" })}</Alert>
      )}
      {suggestions.data === undefined ? (
        <ContentCard>
          {suggestions.isError ? (
            <LoadFailed
              title={t("history.loadFailed")}
              retrying={suggestions.isFetching}
              onRetry={() => {
                void suggestions.refetch();
              }}
            />
          ) : (
            <LoadingRows label={t("history.loading")} />
          )}
        </ContentCard>
      ) : (
        <>
          <RowsSection
            title={t("favourites.title")}
            empty={favourites.length === 0 ? t("favourites.empty") : undefined}
            emptyIcon="star"
          >
            {favourites.map((suggestion) => (
              <Row
                key={suggestion.favouriteId}
                name={suggestion.name}
                actions={canEdit ? favouriteButton(suggestion) : null}
              />
            ))}
          </RowsSection>
          <RowsSection
            title={t("history.heading")}
            empty={history.length === 0 ? t("history.empty") : undefined}
            emptyIcon="history"
          >
            {history.map((suggestion) => (
              <Row
                key={suggestion.historyId}
                name={suggestion.name}
                detail={
                  suggestion.lastBoughtAt === null
                    ? t("history.bought", { count: suggestion.timesBought })
                    : t("history.boughtLast", {
                        count: suggestion.timesBought,
                        date: day.format(new Date(suggestion.lastBoughtAt)),
                      })
                }
                actions={
                  canEdit ? (
                    <>
                      {favouriteButton(suggestion)}
                      <RowButton
                        icon="trash-2"
                        label={t("history.removeNamed", { name: suggestion.name })}
                        offline={!online}
                        disabled={busy}
                        onClick={() => {
                          setRemoving(suggestion);
                        }}
                      />
                    </>
                  ) : null
                }
              />
            ))}
          </RowsSection>
        </>
      )}
      {removing === undefined ? null : (
        <RemoveEntry
          entry={removing}
          onClose={() => {
            setRemoving(undefined);
          }}
        />
      )}
    </PageLayout>
  );
}

/** A titled group and its rows, or why there are none, in its card. */
function RowsSection({
  title,
  empty,
  emptyIcon,
  children,
}: {
  readonly title: string;
  /** What to say when there are no rows; undefined while there are. */
  readonly empty: string | undefined;
  readonly emptyIcon: IconName;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <Section title={<span id={headingId}>{title}</span>}>
      <ContentCard>
        {empty === undefined ? (
          <RowList labelledBy={headingId}>{children}</RowList>
        ) : (
          <EmptyState icon={emptyIcon} title={empty} compact />
        )}
      </ContentCard>
    </Section>
  );
}

function Row({
  name,
  detail,
  actions,
}: {
  readonly name: string;
  readonly detail?: string;
  readonly actions: ReactNode;
}) {
  return (
    <li className={cn(rowClasses, "flex items-center gap-2 px-4 py-1")}>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-1.5">
        <span className="type-body text-foreground wrap-anywhere">{name}</span>
        {detail === undefined ? null : (
          <span className="type-body-sm text-subtle-foreground">{detail}</span>
        )}
      </span>
      {actions}
    </li>
  );
}

/** A row's action; each needs a connection, so offline it is disabled and says so. */
function RowButton({
  icon,
  label,
  offline,
  disabled,
  onClick,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly offline: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
}) {
  return (
    <NeedsConnection offline={offline}>
      <IconButton
        label={label}
        icon={<Icon name={icon} size={16} />}
        disabled={offline || disabled}
        onClick={onClick}
      />
    </NeedsConnection>
  );
}

/**
 * Removes a history entry after a confirmation, as it can't be brought back; a favourite of the
 * same name stays.
 */
function RemoveEntry({
  entry,
  onClose,
}: {
  readonly entry: ShoppingSuggestion;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("shopping-list");
  const remove = useRemoveHistoryEntry();
  const { historyId } = entry;
  return (
    <ConfirmDialog
      title={t("history.removeTitle", { name: entry.name })}
      body={t(entry.favourite ? "history.removeBodyFavourite" : "history.removeBody")}
      cancelLabel={t("history.removeCancel")}
      confirmLabel={t("history.removeConfirm")}
      pending={remove.isPending}
      error={remove.error}
      onConfirm={() => {
        if (historyId !== null) remove.mutate(historyId, { onSuccess: onClose });
      }}
      onClose={onClose}
    />
  );
}
