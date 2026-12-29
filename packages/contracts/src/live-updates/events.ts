import { z } from "zod";
import { moduleKeySchema } from "../modules.ts";

const KEBAB = "[a-z][a-z0-9]*(?:-[a-z0-9]+)*";

/** A platform event's type, which has no prefix, such as `module-switched`. */
export const PLATFORM_EVENT_TYPE_PATTERN = new RegExp(`^${KEBAB}$`);

/** A module event's type: `<moduleKey>.<name>`, such as `shopping-list.item-ticked`. */
export const MODULE_EVENT_TYPE_PATTERN = new RegExp(`^${KEBAB}\\.${KEBAB}$`);

export const eventTypeSchema = z
  .string()
  .max(100)
  .refine(
    (type) => PLATFORM_EVENT_TYPE_PATTERN.test(type) || MODULE_EVENT_TYPE_PATTERN.test(type),
    "Not an event type, such as module-switched or shopping-list.item-ticked",
  )
  .describe("An event's type: a platform event's name, or `<moduleKey>.<name>`.");

/**
 * What every live event carries besides its own fields, which are ids, never content
 * (docs/live-updates/decisions/0001-websocket-with-replay.md).
 */
export const liveEventBaseSchema = z.strictObject({
  type: eventTypeSchema,
  occurredAt: z.iso.datetime().describe("When the server published the event."),
  sequence: z
    .int()
    .min(1)
    .optional()
    .describe(
      "The event's place in the stream, one counter for the whole server; ephemeral events have none (0002).",
    ),
});

/** Any live event, as the client receives it before it reads the event's own fields. */
export const liveEventSchema = liveEventBaseSchema.loose();
export type LiveEvent = z.infer<typeof liveEventSchema>;

/** The fields the server stamps on an event when it publishes it. */
type StampedField = "type" | "occurredAt" | "sequence";

/** A live event type: its name and the schema of the whole event. */
export interface LiveEventDefinition<
  Type extends string = string,
  // No fields of its own: the shape every definition, whatever its fields, is assignable to.
  // oxlint-disable-next-line typescript/no-generated-empty-object-type -- the empty shape is meant.
  Fields extends z.ZodRawShape = Record<never, never>,
> {
  readonly type: Type;
  readonly schema: z.ZodObject<
    Omit<typeof liveEventBaseSchema.shape, "type"> & { type: z.ZodLiteral<Type> } & Fields,
    z.core.$strict
  >;
}

/**
 * What a publisher gives for an event: its type and own fields; the server stamps the rest. Given a
 * union of definitions, it is the union of their payloads.
 */
export type LiveEventPayload<Definition extends LiveEventDefinition> =
  Definition extends LiveEventDefinition
    ? Omit<z.input<Definition["schema"]>, StampedField> & { readonly type: Definition["type"] }
    : never;

/**
 * Defines a live event type: module types are `<moduleKey>.<name>`, platform types have no prefix.
 * Its fields carry ids, never content.
 */
export function defineLiveEvent<const Type extends string, const Fields extends z.ZodRawShape>(
  type: Type,
  fields: Fields,
): LiveEventDefinition<Type, Fields> {
  if (!eventTypeSchema.safeParse(type).success) {
    throw new Error(`${JSON.stringify(type)} is not an event type`);
  }
  return {
    type,
    schema: z.strictObject({
      ...liveEventBaseSchema.shape,
      type: z.literal(type),
      ...fields,
    }),
  };
}

/** An admin switched a module on or off; every member hears of it, whatever their permission. */
export const moduleSwitchedEvent = defineLiveEvent("module-switched", {
  moduleKey: moduleKeySchema,
  on: z.boolean().describe("The module's new state."),
});

/** The member's permission on a module changed; it reaches them even when it is now none. */
export const permissionsChangedEvent = defineLiveEvent("permissions-changed", {
  moduleKey: moduleKeySchema,
});

/**
 * The member's notifications changed: one arrived, was read or was withdrawn. It reaches only the
 * members it changed for, so their other tabs and devices refetch the list and its unread count.
 */
export const notificationsChangedEvent = defineLiveEvent("notifications-changed", {});

/**
 * The family's member list changed: someone joined, left, or had their name, avatar, role or
 * status changed. It reaches the whole family, so every screen reloads the members it shows.
 */
export const membersChangedEvent = defineLiveEvent("members-changed", {});

/**
 * The member's bar in the mobile app changed: they picked other modules, or went back to the
 * default. It reaches only them, so their other devices load it again.
 */
export const barChangedEvent = defineLiveEvent("bar-changed", {});

/** The platform's own event types, which belong to no module. */
export const platformLiveEvents = [
  moduleSwitchedEvent,
  permissionsChangedEvent,
  notificationsChangedEvent,
  membersChangedEvent,
  barChangedEvent,
] as const;

export type PlatformLiveEvent = z.infer<(typeof platformLiveEvents)[number]["schema"]>;
