import { randomUUID } from "node:crypto";
import { defineLiveEvent, defineRoute, type LiveEventPayload } from "@nothomealone/contracts";
import { z } from "zod";
import type { LiveEvents } from "../../src/platform/live-updates/live-events.ts";
import {
  moduleRoute,
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleFactory,
  type ModuleNotificationType,
  type RoleDefaults,
} from "../../src/platform/modules/index.ts";
import type { ModuleNotifications } from "../../src/platform/notifications/index.ts";

/**
 * A module for tests only, as a worked example of the module contract: one route that needs view
 * and one that needs edit, and live events. Its routes are declared here rather than in
 * packages/contracts, so they stay out of the API and its OpenAPI file.
 */
export const FIXTURE_MODULE_KEY = "fixture-notes";

const noteSchema = z.strictObject({ text: z.string() });

/** A note was added; it carries the note's id, never its text. */
export const noteAddedEvent = defineLiveEvent("fixture-notes.note-added", { noteId: z.uuid() });

/** Someone is typing a note: ephemeral, as chat's typing is. */
export const noteTypingEvent = defineLiveEvent("fixture-notes.note-typing", {
  memberId: z.uuid(),
});

/** A note was added: a notification type tests may give the fixture to declare. */
export const noteAddedNotification: ModuleNotificationType = {
  name: "note-added",
  titleKey: "notifications.noteAdded.title",
  bodyKey: "notifications.noteAdded.body",
  audience: "members",
};

/** The full type of {@link noteAddedNotification}. */
export const NOTE_ADDED_NOTIFICATION = `${FIXTURE_MODULE_KEY}.${noteAddedNotification.name}`;

export type FixtureLiveEvent = LiveEventPayload<typeof noteAddedEvent | typeof noteTypingEvent>;

export const fixtureRoutes = {
  listNotes: defineRoute({
    method: "get",
    path: "/api/v1/fixture-notes",
    operationId: "listFixtureNotes",
    description: "Lists the fixture's notes.",
    module: FIXTURE_MODULE_KEY,
    access: "view",
    responses: { 200: z.strictObject({ notes: z.array(noteSchema) }) },
  }),
  addNote: defineRoute({
    method: "post",
    path: "/api/v1/fixture-notes",
    operationId: "addFixtureNote",
    description: "Adds a note to the fixture.",
    module: FIXTURE_MODULE_KEY,
    access: "edit",
    request: { body: noteSchema },
    responses: { 201: noteSchema },
  }),
} as const;

/**
 * Parents edit and Children view, unless a test gives its own defaults. Given the live events port,
 * adding a note tells everyone with view. It declares no notification type unless given some.
 */
export function fixtureModule(
  roleDefaults: RoleDefaults = { parent: "edit", child: "view" },
  liveEvents?: LiveEvents<FixtureLiveEvent>,
  notificationTypes?: readonly ModuleNotificationType[],
): ModuleDefinition {
  const notes: { text: string }[] = [];
  return {
    key: FIXTURE_MODULE_KEY,
    nameKey: "name",
    roleDefaults,
    routes: [
      moduleRoute(fixtureRoutes.listNotes, () => ({ status: 200, body: { notes } })),
      moduleRoute(fixtureRoutes.addNote, ({ body }) => {
        notes.push(body);
        liveEvents?.publish(
          { type: noteAddedEvent.type, noteId: randomUUID() },
          { audience: { kind: "module" } },
        );
        return { status: 201, body };
      }),
    ],
    eventTypes: [noteAddedEvent, noteTypingEvent],
    memberRemoved: () => noFilesToRemove,
    deleteData: () => noFilesToRemove,
    ...(notificationTypes === undefined ? {} : { notificationTypes }),
  };
}

/**
 * The fixture as its composition root builds it, keeping the ports it gets for tests to publish
 * and notify through.
 */
export interface ComposedFixtureModule {
  readonly create: ModuleFactory;
  /** The live events port the platform gave it; throws before the app is built. */
  liveEvents(): LiveEvents<FixtureLiveEvent>;
  /** The notifications port the platform gave it; throws before the app is built. */
  notifications(): ModuleNotifications;
}

export function composedFixtureModule(
  roleDefaults?: RoleDefaults,
  options: { readonly notificationTypes?: readonly ModuleNotificationType[] } = {},
): ComposedFixtureModule {
  let given: Pick<ModulePlatformPorts, "liveEvents" | "notifications"> | undefined;
  const built = (): Pick<ModulePlatformPorts, "liveEvents" | "notifications"> => {
    if (given === undefined) throw new Error("The fixture module was not built yet");
    return given;
  };
  return {
    create: ({ liveEvents, notifications }) => {
      given = { liveEvents, notifications };
      return fixtureModule(roleDefaults, liveEvents, options.notificationTypes);
    },
    liveEvents: () => built().liveEvents,
    notifications: () => built().notifications,
  };
}

interface ModulePlatformPorts {
  readonly liveEvents: LiveEvents<FixtureLiveEvent>;
  readonly notifications: ModuleNotifications;
}
