import type {
  Member,
  Place,
  PlaceIcon,
  Reminder,
  ReminderMoment,
  ReminderPlace,
} from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { memberName } from "../../shell/member-name.ts";
import { useFormatUntil } from "./sharing-time.ts";
import { useClock } from "./use-clock.ts";

/** What a reminder's sentences are made from: the family's places and members, and the caller. */
export interface ReminderContext {
  readonly me: string;
  readonly places: readonly Place[];
  readonly members: readonly Member[];
}

/** The icon of where a reminder comes: its place's, the kind's, or a plain pin once it is deleted. */
export function reminderPlaceIcon(place: ReminderPlace, places: readonly Place[]): PlaceIcon {
  if (place.kind === "any") return place.icon;
  return places.find((entry) => entry.id === place.placeId)?.icon ?? "pin";
}

/** The words of a reminder: when it comes, and why it can't work, from the server's code alone. */
export function useReminderWords({ me, places, members }: ReminderContext) {
  const { t } = useTranslation("location");
  const formatUntil = useFormatUntil(useClock());

  /** The person's name; empty for one the family's list doesn't hold. */
  function nameOf(memberId: string): string {
    const member = members.find((entry) => entry.id === memberId);
    return member === undefined ? "" : memberName(member, t);
  }

  function placeInSentence(place: ReminderPlace): string | undefined {
    return place.kind === "any"
      ? t(`reminders.anyPlaceInSentence.${place.icon}`)
      : places.find((entry) => entry.id === place.placeId)?.name;
  }

  /** "When you arrive at Home", without the place once it is deleted. */
  function when(reminder: Reminder): string {
    const place = placeInSentence(reminder.place);
    const who = reminder.memberId === me ? "you" : "other";
    const moment: ReminderMoment | `${ReminderMoment}NoPlace` =
      place === undefined ? `${reminder.when}NoPlace` : reminder.when;
    return t(`reminders.when.${who}.${moment}`, { name: nameOf(reminder.memberId), place });
  }

  /** Why the reminder can't work now, as a title and what to do about it; undefined while it can. */
  function notWorking(
    reminder: Reminder,
  ): { readonly title: string; readonly body: string } | undefined {
    if (reminder.notWorking === null) return undefined;
    const { reason, pausedUntil } = reminder.notWorking;
    const name = nameOf(reminder.memberId);
    switch (reason) {
      case "person-paused":
        return {
          title:
            pausedUntil === undefined
              ? t("states.paused")
              : t("states.pausedUntil", { time: formatUntil(pausedUntil) }),
          body: t("reminders.reasons.person.body", { name }),
        };
      case "person-not-sharing":
        return {
          title: t("states.notSharing"),
          body: t("reminders.reasons.person.body", { name }),
        };
      case "person-not-shown":
        return {
          title: t("places.alerts.notSharing"),
          body: t("reminders.reasons.person.body", { name }),
        };
      case "person-location-off":
        return {
          title: t("states.locationOff"),
          body: t("reminders.reasons.person-location-off.body", { name }),
        };
      case "no-place-of-the-kind":
        return {
          title:
            reminder.place.kind === "any"
              ? t(`reminders.noPlaceLeft.${reminder.place.icon}`)
              : t("reminders.reasons.place-deleted.title"),
          body: t("reminders.reasons.no-place-of-the-kind.body"),
        };
      case "own-location-not-used":
        return pausedUntil === undefined
          ? {
              title: t("locationSwitch.off"),
              body: t("locationSwitch.reminderForm.notWorkingOff"),
            }
          : {
              title: t("locationSwitch.pausedUntil", { time: formatUntil(pausedUntil) }),
              body: t("locationSwitch.reminderForm.notWorkingPaused"),
            };
      default:
        return {
          title: t(`reminders.reasons.${reason}.title`),
          body: t(`reminders.reasons.${reason}.body`),
        };
    }
  }

  return { nameOf, when, notWorking };
}
