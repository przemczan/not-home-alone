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
const arrival: Delivery = {
  moduleKey: MODULE,
  audience: { kind: "connections", memberId: "member-1", placeId: "place-1", until: UNTIL },
};

describe("mayReach", () => {
  it("keeps an arrival told to connections from every member, whom it is about included", () => {
    expect(mayReach(arrival, member, access(true, "edit"))).toBe(false);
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
    ["the ability, the member's choice and a ticked place", true, true, "place-1", true],
    ["no choice, or a place no longer ticked", true, true, "place-2", false],
    ["no ability", false, true, "place-1", false],
    ["the module off", true, false, "place-1", false],
  ] as const)("an arrival with %s", (_case, ability, on, knownPlaceId, expected) => {
    // No permission on the module, as a connection is never given one on Location.
    const connection: ConnectionCaller = {
      connectionId: "connection",
      familyId: "family",
      permissionFor: () => "none",
      hasAbility: () => ability,
    };
    const modules = {
      isOn: () => on,
      mayKnowOf: (_moduleKey: string, memberId: string, placeId: string) =>
        memberId === "member-1" && placeId === knownPlaceId,
    };
    expect(mayReachConnection(arrival, connection, modules, UNTIL)).toBe(expected);
    const tooLate = new Date(UNTIL.getTime() + 1);
    expect(mayReachConnection(arrival, connection, modules, tooLate)).toBe(false);
  });
});
