import { Alert, PageHeader, PageLayout } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { BackLink } from "./event-parts.tsx";
import { EventForm, type NewEventStart } from "./event-form.tsx";
import { mayEdit } from "./event-rules.ts";
import { calendarPath, eventPath, type NewEventSearch } from "./paths.ts";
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
 * Makes an event, starting where it was picked on the calendar if it was, in the category the
 * address names if it does, then opens it; a member who may only view is told so instead of a form.
 */
export function NewEventPage({ search }: { readonly search: NewEventSearch }) {
  const { t } = useTranslation("calendar");
  const navigate = useNavigate();
  const viewer = useEventViewer();
  const { family } = useShownTimeZone();

  return (
    <PageLayout width="narrow">
      <PageHeader eyebrow={<BackLink />} title={t("form.newTitle")} />
      {viewer === undefined || family === undefined ? null : mayEdit(viewer) ? (
        <EventForm
          familyZone={family}
          start={startOf(search)}
          category={search.category}
          memberId={viewer.memberId}
          onSaved={(event) => {
            void navigate({ href: eventPath(event.id, event.occurrence) });
          }}
          onCancel={() => {
            void navigate({ to: calendarPath });
          }}
        />
      ) : (
        <Alert tone="danger">{t("errors.modulePermissionTooLow", { ns: "common" })}</Alert>
      )}
    </PageLayout>
  );
}
