import { defineRoute } from "@nothomealone/contracts";
import { z } from "zod";
import {
  moduleRoute,
  noFilesToRemove,
  type ModuleDefinition,
  type RoleDefaults,
} from "../../src/platform/modules/index.ts";

/**
 * A module for tests only, as a worked example of the module contract: one route that needs view
 * and one that needs edit. Its routes are declared here rather than in packages/contracts, so they
 * stay out of the API and its OpenAPI file.
 */
export const FIXTURE_MODULE_KEY = "fixture-notes";

const noteSchema = z.strictObject({ text: z.string() });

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

/** Parents edit and Children view, unless a test gives its own defaults. */
export function fixtureModule(
  roleDefaults: RoleDefaults = { parent: "edit", child: "view" },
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
        return { status: 201, body };
      }),
    ],
    eventTypes: [{ type: `${FIXTURE_MODULE_KEY}.note-added`, schema: noteSchema }],
    memberRemoved: () => noFilesToRemove,
    deleteData: () => noFilesToRemove,
  };
}
