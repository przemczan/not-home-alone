import type { Permission } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import type { ConnectionCaller } from "../http/caller.ts";
import {
  mayReach,
  mayReachConnection,
  type Delivery,
  type ModuleAccess,
  type Recipient,
} from "./audience-filter.ts";

const MODULE = "fixture-notes";
const member: Recipient = { memberId: "member-1", role: "child", isAdmin: false };

function access(on: boolean, permission: Permission): ModuleAccess {
  return { isOn: () => on, permissionFor: () => permission };
}

const toModule: Delivery = { moduleKey: MODULE, audience: { kind: "module" } };
const toMember: Delivery = {
  moduleKey: MODULE,
  audience: { kind: "members", memberIds: [member.memberId] },
};
const toOthers: Delivery = {
  moduleKey: MODULE,
  audience: { kind: "members", memberIds: ["member-2"] },
};

const UNTIL = new Date("2027-03-10T10:00:00.000Z");
const homeOrAway: Delivery = {
  moduleKey: MODULE,
  audience: { kind: "home-or-away", about: ["member-1", "member-2"], until: UNTIL },
};

describe("mayReach", () => {
  it("keeps a home or away event from every member, one it is about included", () => {
    expect(mayReach(homeOrAway, member, access(true, "edit"))).toBe(false);
  });

  it.each([
    ["on, view, everyone with view", toModule, access(true, "view"), true],
    ["on, edit, everyone with view", toModule, access(true, "edit"), true],
    ["on, view, listed", toMember, access(true, "view"), true],
    ["switched off", toModule, access(false, "edit"), false],
    ["switched off, listed", toMember, access(false, "edit"), false],
    ["permission none", toModule, access(true, "none"), false],
    ["permission none, listed", toMember, access(true, "none"), false],
    ["not in the members audience", toOthers, access(true, "edit"), false],
  ] as const)("a module event: %s → %s", (_case, delivery, modules, expected) => {
    expect(mayReach(delivery, member, modules)).toBe(expected);
  });

  it.each([
    ["to everyone", { moduleKey: null, audience: { kind: "everyone" } }, true],
    [
      "to the member",
      { moduleKey: null, audience: { kind: "members", memberIds: [member.memberId] } },
      true,
    ],
    [
      "to others",
      { moduleKey: null, audience: { kind: "members", memberIds: ["member-2"] } },
      false,
    ],
  ] as const)(
    "a platform event %s skips the module gate, even off with none",
    (_case, delivery, expected) => {
      expect(mayReach(delivery, member, access(false, "none"))).toBe(expected);
    },
  );
});

describe("mayReachConnection", () => {
  it.each([
    ["the ability and every member's choice", true, true, ["member-1", "member-2"], true],
    ["one member who hasn't chosen it", true, true, ["member-1"], false],
    ["no ability", false, true, ["member-1", "member-2"], false],
    ["the module off", true, false, ["member-1", "member-2"], false],
  ] as const)("a home or away event with %s", (_case, ability, on, choosers, expected) => {
    // No permission on the module, as a connection is never given one on Location.
    const connection: ConnectionCaller = {
      connectionId: "connection",
      familyId: "family",
      permissionFor: () => "none",
      mayKnowWhoIsHome: () => ability,
    };
    const modules = {
      isOn: () => on,
      mayKnowWhenHome: (_moduleKey: string, memberId: string) =>
        choosers.some((chooser) => chooser === memberId),
    };
    expect(mayReachConnection(homeOrAway, connection, modules, UNTIL)).toBe(expected);
    const tooLate = new Date(UNTIL.getTime() + 1);
    expect(mayReachConnection(homeOrAway, connection, modules, tooLate)).toBe(false);
  });
});
