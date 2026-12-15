import { describe, expect, it } from "vitest";
import { fixtureModule } from "../../../test/fixture-module/index.ts";
import type { ModuleDefinition } from "./module-definition.ts";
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
