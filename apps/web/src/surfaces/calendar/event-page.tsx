import { problemTypes, type CalendarEvent, type EventScope } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  DescriptionList,
  Dialog,
  Icon,
  IconButton,
  Menu,
  PageHeader,
  PageLayout,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useCalendarEvent,
  useDeleteCalendarEvent,
  useShareCalendarEvent,
} from "../../api/calendar.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useItemActions } from "../../shell/item-actions/use-item-actions.tsx";
import { MadeThroughLines } from "../../shell/made-through.tsx";
import { ModuleLink } from "../../shell/module-link.tsx";
import { repeatSummary } from "../../shell/repeat/repeat-summary.ts";
import { EventComments } from "./event-comments.tsx";
import { BackLink, eventErrorText, PrivateMark, whenText } from "./event-parts.tsx";
import { EventForm } from "./event-form.tsx";
import { mayDelete, mayEdit, mayShare, type EventViewer } from "./event-rules.ts";
import { MyReminders } from "./my-reminders.tsx";
import { calendarPath, eventPath } from "./paths.ts";
import { ScopeDialog } from "./scope-dialog.tsx";
import { TimeZoneNote, useShownTimeZone } from "./shown-time-zone.tsx";
import { zoneName } from "./time.ts";
import { useEventViewer } from "./use-event-viewer.ts";

/**
 * One event at one occurrence: when it is, in the zone shown, where, who takes part and how it
 * repeats, with the actions the member may take on it, each shown only when the server's rules
 * allow it (event-rules.ts), the member's own reminders on it, which anyone who sees it sets, and
 * the occurrence's comments. Edit opens the event's form in a dialog over it.
 */
export function EventPage({
  eventId,
  occurrence,
}: {
  readonly eventId: string;
  readonly occurrence: string | undefined;
}) {
  const { t } = useTranslation("calendar");
  const navigate = useNavigate();
  const details = useCalendarEvent(eventId, occurrence);
  const viewer = useEventViewer();
  const { family } = useShownTimeZone();
  const [editing, setEditing] = useState(false);
  const backLink = <BackLink />;

  if (details.isError) {
    // An event deleted while the member looks at it, or another's private one, is not found.
    const notFound = problemTypeOf(details.error) === problemTypes.notFound;
    return (
      <PageLayout>
        {backLink}
        <Alert tone="danger">{t(notFound ? "event.notFound" : "event.loadFailed")}</Alert>
      </PageLayout>
    );
  }
  if (!details.isSuccess || viewer === undefined || family === undefined) {
    return <PageLayout>{backLink}</PageLayout>;
  }
  const event = details.data;

  return (
    <PageLayout>
      <EventHeading
        event={event}
        viewer={viewer}
        backLink={backLink}
        onEdit={() => {
          setEditing(true);
        }}
      />
      <TimeZoneNote />
      <EventFacts event={event} />
      <MyReminders event={event} />
      <EventComments event={event} viewer={viewer} />
      {editing ? (
        <EventForm
          event={event}
          familyZone={family}
          memberId={viewer.memberId}
          onSaved={(saved) => {
            setEditing(false);
            // A change to this and the following occurrences answers a new series: it shows in
            // this one's place, so Back still returns to the calendar.
            void navigate({ href: eventPath(saved.id, saved.occurrence), replace: true });
          }}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
    </PageLayout>
  );
}

/**
 * The title with Edit, Delete and Share beside it, then a ⋯ menu of other modules' actions on a
 * shared event, such as Send to chat, while it holds one, and Delete's confirmation, which asks of
 * a repeating event what to delete.
 */
function EventHeading({
  event,
  viewer,
  backLink,
  onEdit,
}: {
  readonly event: CalendarEvent;
  readonly viewer: EventViewer;
  readonly backLink: ReactNode;
  readonly onEdit: () => void;
}) {
  const { t, i18n } = useTranslation("calendar");
  const navigate = useNavigate();
  const zone = useShownTimeZone();
  const itemActions = useItemActions({
    // A repeating event's link opens its series; the opened occurrence, as When shows it, goes in
    // the text instead.
    link: { module: "calendar", itemId: event.id },
    title: event.title,
    private: event.private,
    ...(event.repeat === null ? {} : { suggestedText: whenText(event, zone.shown, i18n.language) }),
  });
  const deleteEvent = useDeleteCalendarEvent(event.id);
  const share = useShareCalendarEvent(event.id);
  const [confirming, setConfirming] = useState(false);
  const [pendingScope, setPendingScope] = useState<EventScope | undefined>(undefined);
  const canEdit = mayEdit(viewer);
  const canDelete = mayDelete(viewer, event);
  const canShare = mayShare(viewer, event);
  const repeating = event.repeat !== null;
  const close = () => {
    setConfirming(false);
  };
  const remove = (scope: EventScope | undefined) => {
    setPendingScope(scope);
    deleteEvent.mutate(
      scope === undefined
        ? {}
        : { scope, ...(event.occurrence === null ? {} : { occurrence: event.occurrence }) },
      {
        onSuccess: () => {
          void navigate({ to: calendarPath });
        },
        onSettled: () => {
          setPendingScope(undefined);
        },
      },
    );
  };
  const deleteError = deleteEvent.isError
    ? eventErrorText(deleteEvent.error, t, t("event.actionFailed"))
    : undefined;

  return (
    <>
      <PageHeader
        back={backLink}
        title={<span className="wrap-anywhere">{event.title}</span>}
        meta={event.private ? <PrivateMark /> : null}
        description={event.private ? t("event.privateHint") : undefined}
        actions={
          canEdit || canDelete || canShare || itemActions.menuItems.length > 0 ? (
            <>
              {canEdit ? (
                <Button
                  variant="secondary"
                  iconLeft={<Icon name="pencil" size={14} />}
                  onClick={onEdit}
                >
                  {t("event.edit")}
                </Button>
              ) : null}
              {canShare ? (
                <Button
                  variant="secondary"
                  iconLeft={<Icon name="share-2" size={14} />}
                  loading={share.isPending}
                  onClick={() => {
                    share.mutate();
                  }}
                >
                  {t("event.share")}
                </Button>
              ) : null}
              {canDelete ? (
                <Button
                  variant="danger-ghost"
                  iconLeft={<Icon name="trash-2" size={14} />}
                  onClick={() => {
                    deleteEvent.reset();
                    setConfirming(true);
                  }}
                >
                  {t("event.delete")}
                </Button>
              ) : null}
              {itemActions.menuItems.length > 0 ? (
                <Menu
                  align="end"
                  width={220}
                  items={itemActions.menuItems}
                  trigger={
                    <IconButton
                      variant="ghost"
                      label={t("event.moreActions")}
                      icon={<Icon name="more-horizontal" size={16} />}
                    />
                  }
                />
              ) : null}
            </>
          ) : null
        }
      />
      {itemActions.dialog}
      {share.isError ? (
        <Alert tone="danger">{eventErrorText(share.error, t, t("event.actionFailed"))}</Alert>
      ) : null}
      {repeating ? (
        <ScopeDialog
          open={confirming}
          danger
          title={t("scopes.deleteTitle")}
          description={t("scopes.deleteBody", { title: event.title })}
          pending={pendingScope}
          error={deleteError}
          onChoose={remove}
          onClose={close}
        />
      ) : (
        <Dialog
          open={confirming}
          tone="danger"
          title={t("event.deleteTitle")}
          description={t("event.deleteBody", { title: event.title })}
          closeLabel={t("event.close")}
          onClose={close}
          actions={
            <>
              <Button variant="secondary" onClick={close}>
                {t("event.cancel")}
              </Button>
              <Button
                variant="danger"
                loading={deleteEvent.isPending}
                onClick={() => {
                  remove(undefined);
                }}
              >
                {t("event.deleteConfirm")}
              </Button>
            </>
          }
        >
          {deleteError === undefined ? null : <Alert tone="danger">{deleteError}</Alert>}
        </Dialog>
      )}
    </>
  );
}

/**
 * When, its zone, where, its category and a Birthday's year of birth, who takes part, how it
 * repeats, and its description.
 */
function EventFacts({ event }: { readonly event: CalendarEvent }) {
  const { t, i18n } = useTranslation("calendar");
  const { t: common } = useTranslation("common");
  const zone = useShownTimeZone();

  return (
    <Card>
      <div className="flex flex-col gap-4">
        {event.description === "" ? null : (
          <p className="m-0 type-body whitespace-pre-wrap text-foreground wrap-anywhere">
            {event.description}
          </p>
        )}
        <DescriptionList
          items={[
            {
              label: t("event.when"),
              value: event.allDay
                ? t("event.allDayDates", {
                    dates: whenText(event, zone.shown, i18n.language),
                  })
                : whenText(event, zone.shown, i18n.language),
            },
            ...(event.timeZone === null
              ? []
              : [{ label: t("event.timeZone"), value: zoneName(event.timeZone) }]),
            ...(event.placeLink !== null
              ? [{ label: t("event.place"), value: <ModuleLink link={event.placeLink} /> }]
              : event.place === ""
                ? []
                : [{ label: t("event.place"), value: event.place }]),
            { label: t("event.category"), value: t(`categories.${event.category}`) },
            ...(event.category === "birthday" && event.birthYear !== null
              ? [{ label: t("event.birthYear"), value: String(event.birthYear) }]
              : []),
            {
              label: t("event.participants"),
              value:
                event.participants.length === 0 ? (
                  t("event.nobody")
                ) : (
                  <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                    {event.participants.map((participant) => (
                      <li key={participant.memberId}>
                        <Badge tone={participant.removed ? "neutral" : "accent"} size="sm">
                          {participant.removed
                            ? t("event.removedParticipant", { name: participant.displayName })
                            : participant.displayName}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ),
            },
            ...(event.repeat === null
              ? []
              : [
                  {
                    label: t("event.repeats"),
                    value: (
                      <span className="inline-flex items-center gap-1">
                        <Icon name="repeat" size={14} />
                        {repeatSummary(event.repeat, common, i18n.language)}
                      </span>
                    ),
                  },
                ]),
          ]}
        />
        {/* No time for a repeating event's change: it may be another day's, and `updatedAt` this one's. */}
        <MadeThroughLines
          item={event}
          addedAt={event.createdAt}
          changedAt={event.repeat === null ? event.updatedAt : undefined}
        />
      </div>
    </Card>
  );
}
