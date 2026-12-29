import { WebhookAddressNotAllowed } from "./errors.ts";

/** The event types each choice of an admin sends (docs/integrations/webhooks.md#events-to-choose). */
export const eventTypesByChoice = {
  "task-added": ["tasks.task-created", "tasks.task-shown"],
  "task-done": ["tasks.task-done"],
  "chore-approval": [
    "tasks.task-waiting-for-approval",
    "tasks.task-approved",
    "tasks.task-sent-back",
  ],
  "calendar-event-added": ["calendar.event-created", "calendar.event-shown"],
  "calendar-event-changed": ["calendar.event-changed"],
  "calendar-event-deleted": ["calendar.event-deleted"],
  "shopping-item-added": ["shopping-list.item-added"],
  "shopping-item-bought": ["shopping-list.item-ticked"],
  "someone-arrives-at-a-place": ["location.member-arrived-at-place"],
  "someone-leaves-a-place": ["location.member-left-place"],
} as const satisfies Record<string, readonly string[]>;

export type EventChoice = keyof typeof eventTypesByChoice;

/** The choices that tell which ticked places members are at, which each member allows. */
const placeChoices: ReadonlySet<EventChoice> = new Set<EventChoice>([
  "someone-arrives-at-a-place",
  "someone-leaves-a-place",
]);

const choosableTypes: ReadonlySet<string> = new Set(Object.values(eventTypesByChoice).flat());

export function canChooseType(eventType: string): boolean {
  return choosableTypes.has(eventType);
}

/** Why a webhook is off: an admin did it, it answered 410 Gone, or it failed for too long. */
export type SwitchedOffBecause = "admin" | "gone" | "failing";

/** A signing secret as it is stored: sealed, with the one before it while that still signs too. */
export interface SealedSecrets {
  readonly current: Uint8Array;
  readonly previous: { readonly sealed: Uint8Array; readonly until: Date } | null;
}

export interface Webhook {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  readonly address: string;
  readonly inHomeNetwork: boolean;
  readonly events: readonly EventChoice[];
  readonly secrets: SealedSecrets;
  readonly madeBy: string;
  readonly createdAt: Date;
  /** The first failure since something was last delivered. */
  readonly failingSince: Date | null;
  /** Null while it is on. */
  readonly switchedOffBecause: SwitchedOffBecause | null;
  /** Whether the upgrade that ended home or away took events off it, until an admin acts. */
  readonly setUpAgain: boolean;
}

export function isOn(webhook: Pick<Webhook, "switchedOffBecause">): boolean {
  return webhook.switchedOffBecause === null;
}

/** Whether the webhook is on and its admin chose events of the type. */
export function wants(
  webhook: Pick<Webhook, "switchedOffBecause" | "events">,
  eventType: string,
): boolean {
  return (
    isOn(webhook) &&
    webhook.events.some((choice) =>
      (eventTypesByChoice[choice] as readonly string[]).includes(eventType),
    )
  );
}

/** Whether the webhook is on and told who arrives at a place or leaves it. */
export function mayKnowWhoIsHome(webhook: Pick<Webhook, "switchedOffBecause" | "events">): boolean {
  return isOn(webhook) && webhook.events.some((choice) => placeChoices.has(choice));
}

/**
 * Refuses what no delivery could be sent to: `http://` outside the home network, and a user name or
 * password, which would be stored and shown in the clear. Where the name leads is checked at every
 * delivery instead (docs/integrations/webhooks.md#addresses).
 */
export function assertAddressAllowed({
  address,
  inHomeNetwork,
}: Pick<Webhook, "address" | "inHomeNetwork">): void {
  const { protocol, username, password } = new URL(address);
  if (protocol !== "https:" && !inHomeNetwork) {
    throw new WebhookAddressNotAllowed("Outside the home network an address starts with https://");
  }
  if (username !== "" || password !== "") {
    throw new WebhookAddressNotAllowed("An address holds no user name or password");
  }
}
