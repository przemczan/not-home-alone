import type { ShoppingSuggestion } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  PageHeader,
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
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        eyebrow={<BackLink />}
        title={t("history.title")}
        description={t("history.description")}
      />
      <OfflineBanner />
      <DroppedChangesNotice />
      {suggestions.isError && suggestions.data === undefined ? (
        <Alert tone="danger">{t("history.loadFailed")}</Alert>
      ) : null}
      {failed === null ? null : (
        <Alert tone="danger">{t(commonErrorKey(failed), { ns: "common" })}</Alert>
      )}
      {suggestions.data === undefined ? null : (
        <>
          <Section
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
          </Section>
          <Section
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
          </Section>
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
    </div>
  );
}

/** A heading and its rows, or why there are none. */
function Section({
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
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-foreground">
        {title}
      </h2>
      <Card padding="none">
        {empty === undefined ? (
          <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
            {children}
          </ul>
        ) : (
          <EmptyState icon={emptyIcon} title={empty} compact />
        )}
      </Card>
    </section>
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
    <li className="flex min-h-row items-center gap-2 border-t border-solid border-border px-4 py-1 first:border-t-0">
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

/** Removes a history entry after a confirmation; a favourite of the same name stays. */
function RemoveEntry({
  entry,
  onClose,
}: {
  readonly entry: ShoppingSuggestion;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("shopping-list");
  const remove = useRemoveHistoryEntry();
  const online = useOnline();
  const { historyId } = entry;
  return (
    <Dialog
      tone="danger"
      title={t("history.removeTitle", { name: entry.name })}
      description={t(entry.favourite ? "history.removeBodyFavourite" : "history.removeBody")}
      closeLabel={t("item.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("history.removeCancel")}
          </Button>
          <NeedsConnection offline={!online}>
            <Button
              variant="danger"
              loading={remove.isPending}
              disabled={!online}
              onClick={() => {
                if (historyId !== null) remove.mutate(historyId, { onSuccess: onClose });
              }}
            >
              {t("history.removeConfirm")}
            </Button>
          </NeedsConnection>
        </>
      }
    >
      {remove.isError ? (
        <Alert tone="danger">{t(commonErrorKey(remove.error), { ns: "common" })}</Alert>
      ) : null}
    </Dialog>
  );
}
