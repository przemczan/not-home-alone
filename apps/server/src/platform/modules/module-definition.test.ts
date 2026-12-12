import { describe, expectTypeOf, it } from "vitest";
import { noFilesToRemove, type ModuleDefinition } from "./module-definition.ts";

const complete = {
  key: "example",
  nameKey: "name",
  roleDefaults: { parent: "edit", child: "view" },
  routes: [],
  eventTypes: [],
  memberRemoved: () => noFilesToRemove,
  deleteData: () => noFilesToRemove,
} satisfies ModuleDefinition;

describe("ModuleDefinition", () => {
  it("takes a definition with every required field", () => {
    expectTypeOf(complete).toExtend<ModuleDefinition>();
  });

  it("refuses a definition without any one of its required fields", () => {
    type Without<Field extends keyof typeof complete> = Omit<typeof complete, Field>;
    expectTypeOf<Without<"key">>().not.toExtend<ModuleDefinition>();
    expectTypeOf<Without<"nameKey">>().not.toExtend<ModuleDefinition>();
    expectTypeOf<Without<"roleDefaults">>().not.toExtend<ModuleDefinition>();
    expectTypeOf<Without<"routes">>().not.toExtend<ModuleDefinition>();
    expectTypeOf<Without<"eventTypes">>().not.toExtend<ModuleDefinition>();
    expectTypeOf<Without<"memberRemoved">>().not.toExtend<ModuleDefinition>();
    expectTypeOf<Without<"deleteData">>().not.toExtend<ModuleDefinition>();
  });

  it("refuses a role default other than edit, view or none", () => {
    const definition: ModuleDefinition = {
      ...complete,
      // @ts-expect-error -- "admin" is no permission.
      roleDefaults: { parent: "admin", child: "view" },
    };
    expectTypeOf(definition).toExtend<ModuleDefinition>();
  });

  it("refuses a definition literal missing a handler", () => {
    const { deleteData: _deleteData, ...withoutDeleteData } = complete;
    // @ts-expect-error -- every module declares its delete-data handler, even as a stub.
    const definition: ModuleDefinition = withoutDeleteData;
    expectTypeOf(definition).toExtend<ModuleDefinition>();
  });
});
