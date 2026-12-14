import { describe, expect, it } from "vitest";
import { fixtureModule } from "../../../test/fixture-module/index.ts";
import { migratedDatabase } from "../../test-support/test-app.ts";
import { ensureInstanceFamily } from "../family.ts";
import { MemberProfilesChange } from "./member-profiles-change.ts";
import type { MemberProfilesChangedContext, ModuleDefinition } from "./module-definition.ts";
import { ModuleRegistry } from "./module-registry.ts";

describe("MemberProfilesChange", () => {
  it("tells every module with the hook, on the change's connection, and skips one without it", () => {
    const database = migratedDatabase();
    const familyId = ensureInstanceFamily(database.db);
    const calls: string[] = [];
    const recording = (key: string): ModuleDefinition => ({
      ...fixtureModule(),
      key,
      routes: [],
      eventTypes: [],
      memberProfilesChanged: (context: MemberProfilesChangedContext) => {
        expect(context.tx).toBe(database.db);
        calls.push(`${key}:${context.familyId}:${context.memberIds.join(",")}`);
      },
    });
    const withoutHook: ModuleDefinition = {
      ...fixtureModule(),
      key: "no-hook",
      routes: [],
      eventTypes: [],
    };
    const change = new MemberProfilesChange({
      registry: new ModuleRegistry([recording("first"), withoutHook, recording("second")]),
      db: database.db,
    });

    change.changed(familyId, ["member-1", "member-2"]);

    expect(calls).toEqual([
      `first:${familyId}:member-1,member-2`,
      `second:${familyId}:member-1,member-2`,
    ]);
    database.sqlite.close();
  });

  it("tells nobody of no members", () => {
    const database = migratedDatabase();
    const calls: string[] = [];
    const change = new MemberProfilesChange({
      registry: new ModuleRegistry([
        { ...fixtureModule(), memberProfilesChanged: () => calls.push("called") },
      ]),
      db: database.db,
    });

    change.changed(ensureInstanceFamily(database.db), []);

    expect(calls).toEqual([]);
    database.sqlite.close();
  });

  it("lets a handler's failure reach the caller, so the change rolls back", () => {
    const database = migratedDatabase();
    const change = new MemberProfilesChange({
      registry: new ModuleRegistry([
        {
          ...fixtureModule(),
          memberProfilesChanged: () => {
            throw new Error("Re-syncing failed");
          },
        },
      ]),
      db: database.db,
    });

    expect(() => {
      change.changed(ensureInstanceFamily(database.db), ["member-1"]);
    }).toThrow("Re-syncing failed");
    database.sqlite.close();
  });
});
