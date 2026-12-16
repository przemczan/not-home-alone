import { defineRoute } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fixtureModule, fixtureRoutes } from "../../../test/fixture-module/index.ts";
import { moduleRoute, type ModuleDefinition, type ModuleTodayCard } from "./module-definition.ts";
import { ModuleRegistrationError, ModuleRegistry } from "./module-registry.ts";

/** A module with no routes or events of its own, requiring `requires`. */
function moduleKeyed(key: string, requires?: readonly string[]): ModuleDefinition {
  return {
    ...fixtureModule(),
    key,
    routes: [],
    eventTypes: [],
    ...(requires === undefined ? {} : { requires }),
  };
}

describe("ModuleRegistry's required modules", () => {
  it("reads what a module requires, and every module needing one, through others too", () => {
    const registry = new ModuleRegistry([
      moduleKeyed("base"),
      moduleKeyed("middle", ["base"]),
      moduleKeyed("top", ["middle"]),
      moduleKeyed("aside"),
    ]);

    expect(registry.requirementsOf("top")).toEqual(["middle"]);
    expect(registry.requirementsOf("base")).toEqual([]);
    expect(registry.dependantsOf("base")).toEqual(["middle", "top"]);
    expect(registry.dependantsOf("top")).toEqual([]);
  });

  it("refuses a required key no module has", () => {
    expect(() => new ModuleRegistry([moduleKeyed("top", ["missing"])])).toThrow(
      new ModuleRegistrationError('Module top requires "missing", which no module is'),
    );
  });

  it.each([
    ["itself", [moduleKeyed("one", ["one"])]],
    ["another, which requires it", [moduleKeyed("one", ["two"]), moduleKeyed("two", ["one"])]],
    [
      "others, in a longer cycle",
      [moduleKeyed("one", ["two"]), moduleKeyed("two", ["three"]), moduleKeyed("three", ["one"])],
    ],
  ])("refuses a module requiring %s", (_what, modules) => {
    expect(() => new ModuleRegistry(modules)).toThrow(/require each other in a cycle/);
  });
});

describe("ModuleRegistry's Today cards", () => {
  const readFeed = defineRoute({
    method: "get",
    path: "/api/v1/fixture-notes/feed/:secret",
    operationId: "readFixtureFeed",
    description: "Reads the fixture's notes through a secret link.",
    module: "fixture-notes",
    access: "secret-link",
    responses: { 200: z.strictObject({ notes: z.array(z.string()) }) },
  });

  /** The fixture module, with a secret-link route too, declaring `todayCards`. */
  function withCards(todayCards: readonly ModuleTodayCard[]): ModuleDefinition {
    const fixture = fixtureModule();
    return {
      ...fixture,
      routes: [
        ...fixture.routes,
        moduleRoute(readFeed, () => ({ status: 200, body: { notes: [] } })),
      ],
      todayCards,
    };
  }

  it("starts with a card reading its own module's view GET routes", () => {
    expect(
      () => new ModuleRegistry([withCards([{ key: "latest", reads: [fixtureRoutes.listNotes] }])]),
    ).not.toThrow();
  });

  it.each(["Latest", "latest_notes", "", "-latest"])("refuses the card key %j", (key) => {
    expect(() => new ModuleRegistry([withCards([{ key, reads: [] }])])).toThrow(
      new ModuleRegistrationError(
        `The Today card key ${JSON.stringify(key)} of module fixture-notes is not kebab-case, such as to-buy`,
      ),
    );
  });

  it("refuses a card key used twice within the module", () => {
    const card = { key: "latest", reads: [fixtureRoutes.listNotes] };
    expect(() => new ModuleRegistry([withCards([card, card])])).toThrow(
      new ModuleRegistrationError("Module fixture-notes declares the Today card latest twice"),
    );
  });

  it("refuses a card reading a route that isn't its own module's", () => {
    const another = defineRoute({
      method: "get",
      path: "/api/v1/other",
      operationId: "listOther",
      description: "Lists another module's items.",
      module: "other",
      access: "view",
      responses: { 200: z.strictObject({}) },
    });
    expect(() => new ModuleRegistry([withCards([{ key: "latest", reads: [another] }])])).toThrow(
      new ModuleRegistrationError(
        "The Today card latest of module fixture-notes reads listOther, which isn't one of the module's routes",
      ),
    );
  });

  it.each([
    ["a POST", fixtureRoutes.addNote, "addFixtureNote"],
    ["a secret-link GET", readFeed, "readFixtureFeed"],
  ])("refuses a card reading %s", (_what, route, operationId) => {
    expect(() => new ModuleRegistry([withCards([{ key: "latest", reads: [route] }])])).toThrow(
      new ModuleRegistrationError(
        `The Today card latest of module fixture-notes reads ${operationId}, which isn't a GET with view access`,
      ),
    );
  });
});
