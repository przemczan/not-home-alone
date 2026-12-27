import type { TFunction } from "i18next";
import { localDate } from "../../../shell/repeat/repeat-summary.ts";
import type { EventDraft, TaskDraft } from "./drafts.ts";

/** A wall-clock time as a Date in the device's zone, to be written in that same zone. */
function localMoment(date: string, time: string): Date {
  const moment = localDate(date);
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  moment.setHours(hours, minutes);
  return moment;
}

const day = { weekday: "long", day: "numeric", month: "long" } as const;
const time = { hour: "numeric", minute: "2-digit" } as const;

function capitalised(text: string, language: string): string {
  return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
}

/** When an event is: "Monday, December 28, 5:00 – 6:00 PM", as its own wall clock says it. */
export function eventWhen(draft: EventDraft, t: TFunction, language: string): string {
  if (draft.allDay) {
    const date = new Intl.DateTimeFormat(language, day).formatRange(
      localDate(draft.startDate),
      localDate(draft.endDate),
    );
    return capitalised(t("justSayIt.allDay", { date }), language);
  }
  const start = localMoment(draft.startDate, draft.startTime);
  const end = localMoment(draft.endDate, draft.endTime);
  const when =
    draft.startDate === draft.endDate
      ? `${new Intl.DateTimeFormat(language, day).format(start)}, ${new Intl.DateTimeFormat(language, time).formatRange(start, end)}`
      : new Intl.DateTimeFormat(language, { ...day, ...time }).formatRange(start, end);
  return capitalised(when, language);
}

/** When a task is due: "due Wednesday, December 23", with its time if it has one; or undefined. */
export function taskDue(draft: TaskDraft, t: TFunction, language: string): string | undefined {
  if (draft.dueDate === "") return undefined;
  const when =
    draft.dueTime === ""
      ? new Intl.DateTimeFormat(language, day).format(localDate(draft.dueDate))
      : new Intl.DateTimeFormat(language, { ...day, ...time }).format(
          localMoment(draft.dueDate, draft.dueTime),
        );
  return t("justSayIt.due", { when });
}
