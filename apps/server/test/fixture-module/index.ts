import { randomUUID } from "node:crypto";
import { defineLiveEvent, defineRoute, type LiveEventPayload } from "@nothomealone/contracts";
import { z } from "zod";
import type { LiveEvents } from "../../src/platform/live-updates/live-events.ts";
import {
  moduleRoute,
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleFactory,
  type RoleDefaults,
} from "../../src/platform/modules/index.ts";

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
 * adding a note tells everyone with view.
 */
export function fixtureModule(
  roleDefaults: RoleDefaults = { parent: "edit", child: "view" },
  liveEvents?: LiveEvents<FixtureLiveEvent>,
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
  };
}

/** The fixture as its composition root builds it, keeping the port it gets for tests to publish through. */
export interface ComposedFixtureModule {
  readonly create: ModuleFactory;
  /** The port the platform gave it; throws before the app is built. */
  liveEvents(): LiveEvents<FixtureLiveEvent>;
}

export function composedFixtureModule(roleDefaults?: RoleDefaults): ComposedFixtureModule {
  let given: LiveEvents<FixtureLiveEvent> | undefined;
  return {
    create: ({ liveEvents }) => {
      given = liveEvents;
      return fixtureModule(roleDefaults, liveEvents);
    },
    liveEvents: () => {
      if (given === undefined) throw new Error("The fixture module was not built yet");
      return given;
    },
  };
}
