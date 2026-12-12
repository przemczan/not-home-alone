import type { Permission } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { mayReach, type Delivery, type ModuleAccess, type Recipient } from "./audience-filter.ts";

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

describe("mayReach", () => {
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
