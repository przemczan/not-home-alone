import {
  MAX_WEBHOOKS,
  placeWebhookEvents,
  problemTypes,
  type Webhook,
  type WebhookDelivery,
  type WebhookEventChoice,
} from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { connectionErrorKey } from "../../../shell/connections/connection-words.ts";
import { problemTypeOf } from "../../../shell/errors.ts";
import { localDay, useFormatDay } from "../../../shell/format-moment.ts";

/** The events an admin chooses, in the groups and the order the form shows them. */
export const eventGroups = [
  { key: "tasks", events: ["task-added", "task-done", "chore-approval"] },
  {
    key: "calendar",
    events: ["calendar-event-added", "calendar-event-changed", "calendar-event-deleted"],
  },
  { key: "shopping", events: ["shopping-item-added", "shopping-item-bought"] },
  {
    key: "places",
    events: ["someone-arrives-at-a-place", "someone-leaves-a-place"],
  },
] as const satisfies readonly {
  readonly key: string;
  readonly events: readonly WebhookEventChoice[];
}[];

/** Whether an event tells which ticked places members are at, which each member allows. */
export function isAboutPlaces(event: WebhookEventChoice): boolean {
  return placeWebhookEvents.includes(event);
}

/** The words of each event type a webhook is sent (docs/integrations/webhooks.md#events-to-choose). */
const sentEventKeys: Readonly<Record<string, string>> = {
  "webhooks.test": "sent.test",
  "tasks.task-created": "events.task-added",
  "tasks.task-shown": "events.task-added",
  "tasks.task-done": "events.task-done",
  "tasks.task-waiting-for-approval": "sent.choreWaits",
  "tasks.task-approved": "sent.choreApproved",
  "tasks.task-sent-back": "sent.choreSentBack",
  "calendar.event-created": "events.calendar-event-added",
  "calendar.event-shown": "events.calendar-event-added",
  "calendar.event-changed": "events.calendar-event-changed",
  "calendar.event-deleted": "events.calendar-event-deleted",
  "shopping-list.item-added": "events.shopping-item-added",
  "shopping-list.item-ticked": "events.shopping-item-bought",
  // Sent until home or away ended; the server keeps deliveries for 7 days.
  "location.member-got-home": "sent.homeOrAway",
  "location.member-left-home": "sent.homeOrAway",
  "location.everyone-out": "sent.homeOrAway",
  "location.someone-home": "sent.homeOrAway",
  "location.member-arrived-at-place": "events.someone-arrives-at-a-place",
  "location.member-left-place": "events.someone-leaves-a-place",
};

/** The `webhooks` key of an event type's words, or undefined for one this app doesn't know. */
export function sentEventKey(eventType: string): string | undefined {
  return sentEventKeys[eventType];
}

/** Where a webhook sends, as its row shows it: the address's host, with its port. */
export function hostOf({ address }: Pick<Webhook, "address">): string {
  return new URL(address).host;
}

/** What a webhook is told about, in a few words: its one event, or how many. */
export function useToldAbout(): (webhook: Pick<Webhook, "events">) => string {
  const { t, i18n } = useTranslation("webhooks");
  return ({ events }) => {
    const [first] = events;
    if (first === undefined || events.length > 1) return t("eventCount", { count: events.length });
    // It follows the host in one line, so it doesn't start a sentence.
    const event = t(`events.${first}`);
    return event.charAt(0).toLocaleLowerCase(i18n.language) + event.slice(1);
  };
}

/**
 * When a delivery was or will be tried: "Today, 09:31", "Sat 12 Dec, 20:15"; `timeToday` leaves
 * today's day out. `now` is when the deliveries were read.
 */
export function useFormatDeliveryTime(
  now: Date,
): (iso: string, options?: { readonly timeToday: boolean }) => string {
  const { i18n } = useTranslation();
  const formatDay = useFormatDay(now);
  const formatTime = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  return (iso, { timeToday } = { timeToday: false }) => {
    const date = new Date(iso);
    const time = formatTime.format(date);
    return timeToday && localDay(date) === localDay(now) ? time : `${formatDay(date)}, ${time}`;
  };
}

/** Why something didn't arrive, in a sentence or two; undefined when it isn't known. */
export function useCause(): (
  answer: Pick<WebhookDelivery, "status" | "failure">,
) => string | undefined {
  const { t } = useTranslation("webhooks");
  return ({ status, failure }) => {
    if (failure !== null) return t(`cause.${failure}`);
    return status === null ? undefined : t("cause.status", { status });
  };
}

/** The words for a change to a webhook, or a test of one, that the server refused. */
export function useWebhookErrorWords(): (error: unknown) => string {
  const { t } = useTranslation("webhooks");
  const { t: common } = useTranslation();
  return (error) => {
    switch (problemTypeOf(error)) {
      case problemTypes.tooManyWebhooks:
        return t("full", { most: MAX_WEBHOOKS });
      case problemTypes.webhookNotFound:
        return t("errors.notFound");
      case problemTypes.webhookAddressNotAllowed:
        return t("errors.addressNotAllowed");
      default:
        return common(connectionErrorKey(error));
    }
  };
}
