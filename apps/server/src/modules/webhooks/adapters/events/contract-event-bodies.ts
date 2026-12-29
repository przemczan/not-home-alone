import {
  calendarRoutes,
  placesForConnectionsRoutes,
  shoppingListRoutes,
  tasksRoutes,
  WEBHOOK_TEST_EVENT_TYPE,
} from "@nothomealone/contracts";
import type { EventBodies, EventToTell } from "../../ports/event-bodies.ts";

const CALENDAR_EVENT_DELETED = "calendar.event-deleted";

/** Where a receiver with an integration session's token reads what each module's events tell of. */
const readPathByModule: Readonly<Record<string, string>> = {
  tasks: tasksRoutes.getTask.path,
  calendar: calendarRoutes.getCalendarEvent.path,
  "shopping-list": shoppingListRoutes.getShoppingList.path,
  location: placesForConnectionsRoutes.getPlacesForConnections.path,
};

/** The bodies as docs/integrations/webhooks.md#the-request has them: ids only, never a title. */
export class ContractEventBodies implements EventBodies {
  of({ familyId, type, happenedAt, ids }: EventToTell): string {
    const read = readPathOf(type, ids);
    return bodyOf(type, happenedAt, { familyId, ...ids, ...(read === undefined ? {} : { read }) });
  }

  ofTest(familyId: string, at: Date): { readonly type: string; readonly body: string } {
    return {
      type: WEBHOOK_TEST_EVENT_TYPE,
      body: bodyOf(WEBHOOK_TEST_EVENT_TYPE, at, { familyId }),
    };
  }
}

function bodyOf(type: string, at: Date, data: Readonly<Record<string, unknown>>): string {
  return JSON.stringify({ type, timestamp: at.toISOString(), data });
}

function readPathOf(type: string, ids: EventToTell["ids"]): string | undefined {
  if (type === CALENDAR_EVENT_DELETED) return undefined;
  const [moduleKey = ""] = type.split(".");
  return readPathByModule[moduleKey]?.replace(/:(\w+)/g, (_, field: string) =>
    encodeURIComponent(String(ids[field])),
  );
}
