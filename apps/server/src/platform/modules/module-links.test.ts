import type { Permission } from "@nothomealone/contracts";
import { describe, expect, it, vi } from "vitest";
import { fixtureModule } from "../../../test/fixture-module/index.ts";
import type {
  LinkedItem,
  ModuleDefinition,
  ModuleLinkTarget,
  ModuleMemberHolder,
} from "./module-definition.ts";
import { ModuleLinkResolver } from "./module-links.ts";
import { ModuleRegistry } from "./module-registry.ts";

const FAMILY_ID = "family-1";
const NOTE_ID = "note-1";
const member: ModuleMemberHolder = { memberId: "member-1", role: "child", isAdmin: false };
const link = { module: "notes", itemId: NOTE_ID };

/** The module `key`, with the link target given, or none. */
function moduleKeyed(key: string, linkTarget?: ModuleLinkTarget): ModuleDefinition {
  return {
    ...fixtureModule(),
    key,
    routes: [],
    eventTypes: [],
    ...(linkTarget === undefined ? {} : { linkTarget }),
  };
}

function targetAnswering(items: Readonly<Record<string, LinkedItem>>) {
  return { resolve: vi.fn<ModuleLinkTarget["resolve"]>(({ itemId }) => items[itemId]) };
}

/** A resolver over these modules, with the switches and the member's permission tests change. */
function resolverOver(modules: readonly ModuleDefinition[]) {
  const off = new Set<string>();
  const permission = { current: "view" as Permission };
  const resolver = new ModuleLinkResolver({
    registry: new ModuleRegistry(modules),
    switches: { isOn: (moduleKey) => !off.has(moduleKey) },
    permissions: { permissionFor: () => permission.current },
    familyId: FAMILY_ID,
  });
  return { resolver, off, permission };
}

const note: LinkedItem = { title: "Holiday plans", path: `/notes/${NOTE_ID}` };

describe("ModuleLinkResolver", () => {
  it("resolves an item the module answers to its title and path", () => {
    const target = targetAnswering({ [NOTE_ID]: note });
    const { resolver } = resolverOver([moduleKeyed("notes", target)]);

    expect(resolver.resolve(member, link)).toEqual({
      state: "available",
      module: "notes",
      itemId: NOTE_ID,
      title: "Holiday plans",
      path: `/notes/${NOTE_ID}`,
    });
    expect(target.resolve).toHaveBeenCalledWith({ familyId: FAMILY_ID, member, itemId: NOTE_ID });
  });

  it.each([
    ["an unknown module", [moduleKeyed("tasks")]],
    ["a module with no link target", [moduleKeyed("notes")]],
  ])("answers not-available for %s", (_what, modules) => {
    const { resolver } = resolverOver(modules);

    expect(resolver.resolve(member, link)).toEqual({ state: "not-available", module: "notes" });
  });

  it.each<Permission>(["edit", "view", "none"])(
    "answers switched-off for a switched-off module, with permission %s",
    (current) => {
      const target = targetAnswering({ [NOTE_ID]: note });
      const { resolver, off, permission } = resolverOver([moduleKeyed("notes", target)]);
      off.add("notes");
      permission.current = current;

      expect(resolver.resolve(member, link)).toEqual({ state: "switched-off", module: "notes" });
      expect(target.resolve).not.toHaveBeenCalled();
    },
  );

  it("answers not-available to a member with none, never asking the module", () => {
    const target = targetAnswering({ [NOTE_ID]: note });
    const { resolver, permission } = resolverOver([moduleKeyed("notes", target)]);
    permission.current = "none";

    expect(resolver.resolve(member, link)).toEqual({ state: "not-available", module: "notes" });
    expect(target.resolve).not.toHaveBeenCalled();
  });

  it("answers not-available when the module answers nothing", () => {
    const { resolver } = resolverOver([moduleKeyed("notes", targetAnswering({}))]);

    expect(resolver.resolve(member, link)).toEqual({ state: "not-available", module: "notes" });
  });

  it("resolves the same link again once its module is switched back on", () => {
    const { resolver, off } = resolverOver([
      moduleKeyed("notes", targetAnswering({ [NOTE_ID]: note })),
    ]);
    off.add("notes");
    expect(resolver.resolve(member, link).state).toBe("switched-off");

    off.delete("notes");

    expect(resolver.resolve(member, link)).toMatchObject({ state: "available", title: note.title });
  });

  it("cuts a title over 200 characters, never splitting a character", () => {
    const title = `${"a".repeat(199)}😀 and more`;
    const { resolver } = resolverOver([
      moduleKeyed("notes", targetAnswering({ [NOTE_ID]: { ...note, title } })),
    ]);

    expect(resolver.resolve(member, link)).toMatchObject({ title: "a".repeat(199) });
  });

  it.each(["//evil.example", "https://evil.example", "notes/1", "/notes/\n1"])(
    "throws when the module answers the path %j, outside the app",
    (path) => {
      const { resolver } = resolverOver([
        moduleKeyed("notes", targetAnswering({ [NOTE_ID]: { ...note, path } })),
      ]);

      expect(() => resolver.resolve(member, link)).toThrow(/a path outside the app/);
    },
  );
});
