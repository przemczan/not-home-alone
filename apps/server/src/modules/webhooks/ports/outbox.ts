/** Why nothing answered a try. */
export type TryFailure = "address-not-allowed" | "unreachable" | "timed-out" | "secret-unreadable";

/** Which member at which place an event tells of. */
export interface MemberAtPlace {
  readonly memberId: string;
  readonly placeId: string;
}

/** An event kept for the webhooks that want it, whose id receivers tell a repeat by. */
export interface OutboxEvent {
  readonly id: string;
  readonly familyId: string;
  readonly type: string;
  /** The module whose event it is. */
  readonly moduleKey: string;
  /** The request's body, the same at every try. */
  readonly body: string;
  /** The member and the place it tells of; null for any event that isn't for connections. */
  readonly about: MemberAtPlace | null;
  readonly happenedAt: Date;
  /** Past it the event is no longer worth telling; null for no limit. */
  readonly giveUpAt: Date | null;
}

/** An event waiting to be sent to a webhook. */
export interface WaitingDelivery {
  readonly id: string;
  readonly webhookId: string;
  readonly event: OutboxEvent;
  readonly tries: number;
}

/** How a try went. */
export interface TryResult {
  readonly at: Date;
  /** The status answered; null when nothing answered. */
  readonly status: number | null;
  readonly failure: TryFailure | null;
}

export type AfterTry =
  | { readonly state: "delivered" | "given-up" }
  | { readonly state: "waiting"; readonly nextTryAt: Date };

/** A delivery as the admin's list shows it. */
export interface ListedDelivery {
  readonly id: string;
  readonly eventType: string;
  readonly createdAt: Date;
  readonly state: AfterTry["state"];
  readonly tries: number;
  readonly status: number | null;
  readonly failure: TryFailure | null;
  readonly lastTriedAt: Date | null;
  readonly nextTryAt: Date | null;
}

/** What is given up together: all that waits, or what waits for a webhook or from a module. */
export interface WaitingScope {
  readonly webhookId?: string;
  readonly moduleKey?: string;
}

/** The durable outbox: each event once, with a delivery for each webhook it goes to. */
export interface Outbox {
  /** Keeps the event, waiting to be sent to each of the webhooks at once. */
  add(event: OutboxEvent, webhookIds: readonly string[]): void;
  /** Keeps a test already sent, which is never tried again. */
  addTest(event: OutboxEvent, webhookId: string, result: TryResult, isDelivered: boolean): void;
  /** Gives up the webhook's oldest events past the most that may wait. */
  giveUpOldest(familyId: string, webhookId: string, mostWaiting: number, at: Date): void;
  /** The webhooks with something to send now. */
  webhooksWithDue(familyId: string, now: Date): readonly string[];
  /** What the webhook is sent next, the longest due first. */
  nextDue(familyId: string, webhookId: string, now: Date): WaitingDelivery | undefined;
  /** When something is next to be sent to any webhook but the given ones. */
  nextTryAt(familyId: string, exceptWebhookIds: readonly string[]): Date | undefined;
  /** Counts a try; answers false, changing nothing, for a delivery that no longer waits. */
  saveTry(familyId: string, deliveryId: string, result: TryResult, after: AfterTry): boolean;
  /** Gives up a delivery without another try. */
  giveUp(familyId: string, deliveryId: string, at: Date): void;
  giveUpWaiting(familyId: string, scope: WaitingScope, at: Date): void;
  /** The webhook's newest deliveries first. */
  latest(familyId: string, webhookId: string, most: number): readonly ListedDelivery[];
  /** Deletes the deliveries delivered or given up before, then the events with none left. */
  deleteFinishedBefore(familyId: string, before: Date): void;
}
