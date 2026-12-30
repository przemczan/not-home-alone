import type { ConnectionsChoice, Reminder } from "@nothomealone/contracts";
import { useLocationReminders, useOwnConnectionsChoice } from "../../api/location.ts";
import { useLocationPeople } from "./location-people.ts";
import type { OwnLocation } from "./location-switch.ts";

function waitsForPhone({ notWorking }: Reminder): boolean {
  return (
    notWorking?.reason === "no-android-phone" ||
    notWorking?.reason === "waiting-for-phone" ||
    notWorking?.reason === "phone-permission-missing"
  );
}

function integrationsWaitForPhone(choice: ConnectionsChoice | undefined): boolean {
  return choice?.unknownBecause === "no-app" || choice?.unknownBecause === "waiting-for-phone";
}

/** Whether location is on and needed, but no phone of the member's sends it yet. */
export function useNoPhoneSends({ viewerId, state, seeingIds, uses }: OwnLocation): boolean {
  const reminders = useLocationReminders().data?.reminders ?? [];
  const choice = useOwnConnectionsChoice().data;
  const { people } = useLocationPeople();
  if (state !== "on") return false;
  return (
    (seeingIds.length > 0 &&
      people?.you !== undefined &&
      people.you.location.latest === undefined) ||
    reminders.some((reminder) => reminder.memberId === viewerId && waitsForPhone(reminder)) ||
    (uses.integrations && integrationsWaitForPhone(choice))
  );
}
