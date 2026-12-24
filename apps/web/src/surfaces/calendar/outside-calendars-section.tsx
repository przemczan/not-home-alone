import { OUTSIDE_CALENDARS_MAX, type OutsideCalendar } from "@nothomealone/contracts";
import {
  Alert,
  breakpointQueries,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  Section,
  useMediaQuery,
  useToast,
} from "@nothomealone/design-system";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useOutsideCalendars } from "../../api/calendar.ts";
import { RemoveOutsideCalendar, ShareOutsideCalendar } from "./outside-calendar-confirmations.tsx";
import {
  AddOutsideCalendarForm,
  EditOutsideCalendarForm,
  ReplaceLinkForm,
} from "./outside-calendar-forms.tsx";
import { OutsideCalendarRow, type OutsideCalendarTask } from "./outside-calendar-row.tsx";
import { mayManageOutsideCalendars } from "./outside-calendar-rules.ts";
import { useEventViewer } from "./use-event-viewer.ts";
import { useUpdatedWhen } from "./use-updated-when.ts";

/** What is open over the page; the calendar as it was when it opened, so it stays if that goes. */
type Opened =
  | { readonly task: "add" }
  | { readonly task: OutsideCalendarTask; readonly calendar: OutsideCalendar };

const noCalendars: readonly OutsideCalendar[] = [];

/**
 * The outside calendars the member sees and what they may do with them, in the calendar's settings
 * (docs/calendar/spec.md › Outside calendars). Hiding one is on the calendar page.
 */
export function OutsideCalendarsSection() {
  const { t } = useTranslation("calendar");
  const toast = useToast();
  const wide = useMediaQuery(breakpointQueries.md);
  const viewer = useEventViewer();
  const list = useOutsideCalendars();
  const calendars = list.data?.calendars ?? noCalendars;
  const updates = useAwaitedUpdates(calendars);
  const [opened, setOpened] = useState<Opened | undefined>(undefined);
  const addButton = useRef<HTMLButtonElement>(null);

  const mayAdd = viewer !== undefined && mayManageOutsideCalendars(viewer);
  const full = calendars.length >= OUTSIDE_CALENDARS_MAX;

  function close() {
    setOpened(undefined);
  }

  function done(notice: string) {
    close();
    toast.show({ tone: "success", title: notice });
  }

  /** Once the button that opened a form is gone with its row, or with the empty list. */
  function focusAddButton() {
    requestAnimationFrame(() => {
      addButton.current?.focus();
    });
  }

  const add = (
    <Button
      ref={addButton}
      variant="secondary"
      iconLeft={<Icon name="plus" size={14} />}
      onClick={() => {
        setOpened({ task: "add" });
      }}
    >
      {t("outside.add")}
    </Button>
  );
  const addAbove = mayAdd && calendars.length > 0 && !full ? add : null;

  function content() {
    if (list.isPending) {
      return (
        <Card padding="none">
          <LoadingState label={t("outside.getting")} slowMessage={t("states.slow")} rows={2} />
        </Card>
      );
    }
    if (list.data === undefined) {
      return (
        <ErrorState
          title={t("outside.loadFailed")}
          retryLabel={t("states.tryAgain")}
          retrying={list.isFetching}
          onRetry={() => {
            void list.refetch();
          }}
        />
      );
    }
    if (calendars.length === 0) {
      return (
        <Card padding="none">
          <EmptyState
            icon="rss"
            title={mayAdd ? t("outside.emptyTitle") : t("outside.emptyViewTitle")}
            description={mayAdd ? t("outside.emptyText") : t("outside.emptyViewText")}
            action={mayAdd ? add : undefined}
          />
        </Card>
      );
    }
    return (
      <Card padding="none">
        <ul aria-label={t("outside.title")} className="m-0 flex min-w-0 list-none flex-col p-0">
          {calendars.map((calendar) => (
            <OutsideCalendarRow
              key={calendar.id}
              calendar={calendar}
              viewer={viewer}
              onOpen={(task) => {
                setOpened({ task, calendar });
              }}
              onRefreshing={() => {
                updates.announceEndOf(calendar.id);
              }}
            />
          ))}
        </ul>
      </Card>
    );
  }

  function openedOver() {
    if (opened === undefined) return null;
    if (opened.task === "add") {
      return (
        <AddOutsideCalendarForm
          onClose={close}
          onAdded={({ id, name }) => {
            done(t("outside.notices.added", { name }));
            updates.announceEndOf(id);
            focusAddButton();
          }}
        />
      );
    }
    const { task, calendar } = opened;
    const { name } = calendar;
    switch (task) {
      case "edit":
        return (
          <EditOutsideCalendarForm
            calendar={calendar}
            onClose={close}
            onSaved={(saved) => {
              done(t("outside.notices.saved", { name: saved.name }));
            }}
          />
        );
      case "replace-link":
        return (
          <ReplaceLinkForm
            calendar={calendar}
            onClose={close}
            onReplaced={({ id }) => {
              done(t("outside.notices.newLink", { name }));
              updates.announceEndOf(id);
            }}
          />
        );
      case "share":
        return (
          <ShareOutsideCalendar
            calendar={calendar}
            onClose={close}
            onDone={() => {
              done(t("outside.notices.shared", { name }));
            }}
          />
        );
      case "remove":
      default:
        return (
          <RemoveOutsideCalendar
            calendar={calendar}
            onClose={close}
            onDone={() => {
              done(t("outside.notices.removed", { name }));
              focusAddButton();
            }}
          />
        );
    }
  }

  return (
    <Section
      title={t("outside.title")}
      description={t("outside.intro")}
      actions={wide ? addAbove : null}
    >
      {/* On a phone it goes under the text, which has no room beside it. */}
      {wide || addAbove === null ? null : <div>{addAbove}</div>}
      {mayAdd && full ? (
        <Alert live={false} tone="neutral" title={t("outside.refused.tooManyTitle")}>
          {t("outside.refused.tooMany")}
        </Alert>
      ) : null}
      {content()}
      <p role="status" className="sr-only">
        {updates.announcement}
      </p>
      {openedOver()}
    </Section>
  );
}

/**
 * Announces how an update the member asked for ended, by adding a calendar, refreshing it or giving
 * it a new link. Calendars also update by themselves every hour, which is never announced.
 */
function useAwaitedUpdates(calendars: readonly OutsideCalendar[]) {
  const { t } = useTranslation("calendar");
  const updatedWhen = useUpdatedWhen();
  const [awaited, setAwaited] = useState<readonly string[]>([]);
  const [announcement, setAnnouncement] = useState("");

  const ended = calendars.filter(({ id, refreshing }) => awaited.includes(id) && !refreshing);
  if (ended.length > 0) {
    setAwaited(awaited.filter((id) => !ended.some((calendar) => calendar.id === id)));
    setAnnouncement(
      ended
        .map(({ name, error, lastUpdatedAt }) =>
          error !== null || lastUpdatedAt === null
            ? t("outside.notices.didNotUpdate", { name })
            : `${name}: ${t("outside.updated", { when: updatedWhen(lastUpdatedAt) })}`,
        )
        .join(". "),
    );
  }

  return {
    announcement,
    announceEndOf(calendarId: string) {
      setAnnouncement("");
      setAwaited((ids) => [...ids.filter((id) => id !== calendarId), calendarId]);
    },
  };
}
