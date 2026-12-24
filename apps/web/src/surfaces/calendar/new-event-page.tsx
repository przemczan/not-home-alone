import { Alert, Button, Dialog } from "@nothomealone/design-system";
import { useCanGoBack, useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CalendarPage } from "./calendar-page.tsx";
import { calendarViewHref } from "./calendar-search.ts";
import { EventForm, type NewEventStart } from "./event-form.tsx";
import { mayEdit } from "./event-rules.ts";
import { newEventTitleOf, type NewEventSearch } from "./paths.ts";
import { useShownTimeZone } from "./shown-time-zone.tsx";
import { useEventViewer } from "./use-event-viewer.ts";

/** Where the address says the new event starts, if it says. */
function startOf(search: NewEventSearch): NewEventStart | undefined {
  if (search.start !== undefined) {
    const [date = "", time = ""] = search.start.split("T");
    return { allDay: false, start: { date, time } };
  }
  if (search.date !== undefined) return { allDay: true, start: { date: search.date, time: "" } };
  return undefined;
}

/**
 * Leaves the new event's address: back to the screen it was opened from, the calendar's view as
 * the member left it (the views replace their history entry as they move); or, opened by its
 * address alone, on to the calendar at the day given, in place of this entry.
 */
function useLeave(): (date: string | undefined) => void {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  return (date) => {
    if (canGoBack) {
      router.history.back();
      return;
    }
    void navigate({ href: calendarViewHref({ date }), replace: true });
  };
}

/**
 * Makes an event in the form dialog over the calendar, which shows the day it starts on: where it
 * was picked on the calendar if it was, in the category the address names if it does, titled as the
 * module that opened it asked. Closing it goes back, and so does saving it, to the calendar where
 * the new event now shows; a member who may only view is told so instead of a form.
 */
export function NewEventPage({ search }: { readonly search: NewEventSearch }) {
  const { t } = useTranslation("calendar");
  const viewer = useEventViewer();
  const { family } = useShownTimeZone();
  const leave = useLeave();
  const start = startOf(search);
  const title = useLocation({ select: (location) => newEventTitleOf(location.state) });
  const pickedDate = start?.start.date;
  const close = () => {
    leave(pickedDate);
  };

  return (
    <>
      <CalendarPage search={pickedDate === undefined ? {} : { date: pickedDate }} />
      {viewer === undefined || family === undefined ? null : mayEdit(viewer) ? (
        <EventForm
          familyZone={family}
          start={start}
          title={title}
          category={search.category}
          memberId={viewer.memberId}
          onSaved={(event) => {
            leave(event.start.slice(0, "YYYY-MM-DD".length));
          }}
          onClose={close}
        />
      ) : (
        <Dialog
          open
          title={t("form.newTitle")}
          closeLabel={t("event.close")}
          onClose={close}
          actions={
            <Button variant="secondary" onClick={close}>
              {t("event.close")}
            </Button>
          }
        >
          <Alert tone="danger">{t("errors.modulePermissionTooLow", { ns: "common" })}</Alert>
        </Dialog>
      )}
    </>
  );
}
