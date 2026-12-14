import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createCalendarModule } from "./calendar.module.ts";

/** The calendar, as the platform builds it from its ports (src/modules.ts lists it). */
export const calendarModule: ModuleFactory = createCalendarModule;
