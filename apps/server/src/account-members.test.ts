import { afterEach, describe, expect, it } from "vitest";
import { fixtureModule } from "../test/fixture-module/index.ts";
import { makeFamily, type Family } from "../test/support/members.ts";
import { modules as instanceModules } from "./modules.ts";
import type { ModuleFactory, ModuleMembers } from "./platform/modules/index.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** A family whose fixture module keeps the members port the platform gave it. */
async function familyWithMembersPort(): Promise<{
  readonly family: Family;
  readonly members: () => ModuleMembers;
}> {
  let given: ModuleMembers | undefined;
  const keeping: ModuleFactory = (platform) => {
    given = platform.members;
    return fixtureModule();
  };
  const family = await makeFamily({ modules: [...instanceModules, keeping] });
  families.push(family);
  return {
    family,
    members: () => {
      if (given === undefined) throw new Error("The fixture module was not built");
      return given;
    },
  };
}

describe("the members port modules get", () => {
  it("gives each member's display name, and when they joined the family", async () => {
    const { family, members } = await familyWithMembersPort();
    const ann = await family.makeSignedInMember({ role: "parent", displayName: "Ann" });
    const annJoined = family.clock.now();
    family.clock.advance({ minutes: 5 });
    const ben = await family.makeSignedInMember({ role: "child", displayName: "Ben" });
    const benJoined = family.clock.now();

    expect(members().find(ann.member.id)).toMatchObject({
      memberId: ann.member.id,
      displayName: "Ann",
      role: "parent",
      joinedAt: annJoined,
    });
    expect(members().find(ben.member.id)).toMatchObject({
      memberId: ben.member.id,
      displayName: "Ben",
      role: "child",
      joinedAt: benJoined,
    });
    expect(benJoined.getTime() - annJoined.getTime()).toBe(5 * 60_000);
    expect(members().list()).toContainEqual(
      expect.objectContaining({ memberId: ben.member.id, displayName: "Ben", joinedAt: benJoined }),
    );
  });
});
