import type { Permission } from "@nothomealone/contracts";
import { describe, expect, it, vi } from "vitest";
import { fixtureModule } from "../../../test/fixture-module/index.ts";
import type {
  FamilyPost,
  ModuleDefinition,
  ModuleFamilyPostTarget,
  ModuleMemberHolder,
} from "./module-definition.ts";
import { FamilyPostRefused, ModuleFamilyPoster } from "./module-family-posts.ts";
import { ModuleRegistrationError, ModuleRegistry } from "./module-registry.ts";

const member: ModuleMemberHolder = { memberId: "member-1", role: "child", isAdmin: false };
const post: FamilyPost = {
  familyId: "family-1",
  author: member,
  postedByModule: "asker",
  text: "I'm home",
};

/** The module `key`, taking family posts through the target given, or not at all. */
function moduleKeyed(key: string, familyPost?: ModuleFamilyPostTarget): ModuleDefinition {
  return {
    ...fixtureModule(),
    key,
    routes: [],
    eventTypes: [],
    ...(familyPost === undefined ? {} : { familyPost }),
  };
}

function targetNeeding(needs: ModuleFamilyPostTarget["needs"]) {
  const afterCommit = vi.fn<() => Promise<void>>(async () => undefined);
  return {
    needs,
    afterCommit,
    post: vi.fn<ModuleFamilyPostTarget["post"]>(() => ({ afterCommit })),
  };
}

/** A poster over these modules, with the switches and the member's permission tests change. */
function posterOver(modules: readonly ModuleDefinition[]) {
  const off = new Set<string>();
  const permission = { current: "edit" as Permission };
  const permissionFor = vi.fn<() => Permission>(() => permission.current);
  const poster = new ModuleFamilyPoster({
    registry: new ModuleRegistry(modules),
    switches: { isOn: (moduleKey) => !off.has(moduleKey) },
    permissions: { permissionFor },
  });
  return { poster, off, permission, permissionFor };
}

describe("ModuleFamilyPoster", () => {
  it("posts through the one module that takes family posts, answering its after-commit work", async () => {
    const target = targetNeeding("edit");
    const { poster, permissionFor } = posterOver([
      moduleKeyed("notes"),
      moduleKeyed("chat", target),
    ]);

    expect(poster.refusal(member)).toBeUndefined();
    const posted = poster.post(post);

    expect(target.post).toHaveBeenCalledWith(post);
    expect(permissionFor).toHaveBeenCalledWith(member, "chat");
    await posted.afterCommit();
    expect(target.afterCommit).toHaveBeenCalledOnce();
  });

  it("answers switched-off when no module takes family posts", () => {
    const { poster } = posterOver([moduleKeyed("notes")]);

    expect(poster.refusal(member)).toBe("switched-off");
    expect(() => poster.post(post)).toThrow(FamilyPostRefused);
  });

  it.each<Permission>(["edit", "view", "none"])(
    "answers switched-off while the module is off, with permission %s, never posting",
    (current) => {
      const target = targetNeeding("edit");
      const { poster, off, permission } = posterOver([moduleKeyed("chat", target)]);
      off.add("chat");
      permission.current = current;

      expect(poster.refusal(member)).toBe("switched-off");
      expect(() => poster.post(post)).toThrow(expect.objectContaining({ refusal: "switched-off" }));
      expect(target.post).not.toHaveBeenCalled();
    },
  );

  it.each<[ModuleFamilyPostTarget["needs"], Permission]>([
    ["edit", "edit"],
    ["view", "edit"],
    ["view", "view"],
  ])("with needs %s, lets a member with %s post", (needs, current) => {
    const target = targetNeeding(needs);
    const { poster, permission } = posterOver([moduleKeyed("chat", target)]);
    permission.current = current;

    expect(poster.refusal(member)).toBeUndefined();
    poster.post(post);
    expect(target.post).toHaveBeenCalledOnce();
  });

  it.each<[ModuleFamilyPostTarget["needs"], Permission]>([
    ["edit", "view"],
    ["edit", "none"],
    ["view", "none"],
  ])("with needs %s, refuses a member with %s permission-too-low", (needs, current) => {
    const target = targetNeeding(needs);
    const { poster, permission } = posterOver([moduleKeyed("chat", target)]);
    permission.current = current;

    expect(poster.refusal(member)).toBe("permission-too-low");
    expect(() => poster.post(post)).toThrow(
      expect.objectContaining({ refusal: "permission-too-low" }),
    );
    expect(target.post).not.toHaveBeenCalled();
  });

  it("lets a target's own refusal through to the caller", () => {
    const target = targetNeeding("edit");
    target.post.mockImplementation(() => {
      throw new Error("The text is too long");
    });
    const { poster } = posterOver([moduleKeyed("chat", target)]);

    expect(() => poster.post(post)).toThrow("The text is too long");
  });
});

describe("the registry's family post target", () => {
  it("refuses two modules that take family posts", () => {
    expect(
      () =>
        new ModuleRegistry([
          moduleKeyed("chat", targetNeeding("edit")),
          moduleKeyed("notes", targetNeeding("view")),
        ]),
    ).toThrow(ModuleRegistrationError);
  });
});
