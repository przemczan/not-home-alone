import type { ModuleAudience } from "./audience-filter.ts";

/** An event as a module gives it: its type and its own fields, ids only; the server stamps the rest. */
export interface LiveEventFields {
  readonly type: string;
  readonly [field: string]: unknown;
}

export interface PublishOptions {
  readonly audience: ModuleAudience;
  /**
   * An event with no sequence, never kept for replay, such as chat's typing
   * (docs/live-updates/decisions/0002-live-changes-per-module.md).
   */
  readonly ephemeral?: boolean;
}

/**
 * Sends a module's events to open screens, the port the platform gives each module's composition
 * root. Publish in the change's transaction, run through `ModulePlatform.transactions`: the event is
 * kept for the webhooks with the change, and sent once it has committed. Outside a transaction it is
 * sent at once, and one a webhook may choose throws. The event's type must be one the module lists in
 * its definition's `eventTypes`, as `<moduleKey>.<name>`, and its fields must match its schema;
 * anything else throws, as a bug. A module may narrow `Event` to the union of its own events,
 * built with `LiveEventPayload` of its definitions.
 */
export interface LiveEvents<Event extends LiveEventFields = LiveEventFields> {
  publish(event: Event, options: PublishOptions): void;
}
