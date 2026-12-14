import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createCalendarModule } from "./calendar.module.ts";

/** The calendar, as the platform builds it from its ports (src/modules.ts lists it). */
export const calendarModule: ModuleFactory = createCalendarModule;

// What the calendar's reminders and feed read birthdays through
// (docs/calendar/decisions/0010-birthdays-as-built.md).
export {
  listBirthdays,
  type BirthdayItem,
  type BirthdaySources,
  type BirthdayViewer,
  type EventBirthdayItem,
  type ProfileBirthdayItem,
} from "./application/birthdays.ts";
export {
  parseProfileBirthdayId,
  profileBirthdayId,
  profileBirthdaySeries,
  type ProfileBirthday,
} from "./domain/birthdays.ts";
