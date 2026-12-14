import { describe, expect, it } from "vitest";
import {
  mayComment,
  mayDelete,
  mayEdit,
  mayMake,
  maySee,
  maySetOwnReminders,
  mayShare,
  mayTakePart,
  type CalendarActor,
  type CalendarPermission,
  type EventAccess,
} from "./event-permissions.ts";

function actor(
  memberId: string,
  permission: CalendarPermission,
  role: CalendarActor["role"] = "child",
  isAdmin = false,
): CalendarActor {
  return { memberId, role, isAdmin, permission };
}

const shared: EventAccess = { ownerId: "owner", private: false };
const ownPrivate: EventAccess = { ownerId: "owner", private: true };

const permissions: readonly CalendarPermission[] = ["none", "view", "edit"];
const kinds = [
  ["a Parent", "parent", false],
  ["a Child", "child", false],
  ["an admin", "parent", true],
] as const;

describe("seeing an event", () => {
  it("is for everyone on a shared event", () => {
    expect(maySee(actor("someone", "view"), shared)).toBe(true);
    expect(maySee(actor("owner", "edit"), shared)).toBe(true);
  });

  it("is for the owner alone on a private event, never a Parent or an admin", () => {
    expect(maySee(actor("owner", "view"), ownPrivate)).toBe(true);
    expect(maySee(actor("parent", "edit", "parent"), ownPrivate)).toBe(false);
    expect(maySee(actor("admin", "edit", "parent", true), ownPrivate)).toBe(false);
    expect(maySee(actor("sibling", "edit"), ownPrivate)).toBe(false);
  });

  it("refuses everything on another member's private event", () => {
    for (const [, role, isAdmin] of kinds) {
      const member = actor("other", "edit", role, isAdmin);
      expect(mayEdit(member, ownPrivate)).toBe(false);
      expect(mayShare(member, ownPrivate)).toBe(false);
      expect(mayDelete(member, ownPrivate)).toBe(false);
      expect(mayComment(member, ownPrivate)).toBe(false);
      expect(maySetOwnReminders(member, ownPrivate)).toBe(false);
    }
  });
});

describe("making and editing", () => {
  it.each(permissions)("needs edit, alike for every role, with %s", (permission) => {
    const allowed = permission === "edit";
    for (const [, role, isAdmin] of kinds) {
      for (const memberId of ["owner", "other"]) {
        const member = actor(memberId, permission, role, isAdmin);
        expect(mayMake(member)).toBe(allowed);
        expect(mayEdit(member, shared)).toBe(allowed);
      }
      expect(mayEdit(actor("owner", permission, role, isAdmin), ownPrivate)).toBe(allowed);
    }
  });
});

describe("sharing", () => {
  it("is for the owner with edit alone", () => {
    expect(mayShare(actor("owner", "edit"), ownPrivate)).toBe(true);
    expect(mayShare(actor("owner", "view"), ownPrivate)).toBe(false);
    expect(mayShare(actor("owner", "none"), ownPrivate)).toBe(false);
    expect(mayShare(actor("parent", "edit", "parent"), shared)).toBe(false);
    expect(mayShare(actor("admin", "edit", "parent", true), shared)).toBe(false);
  });
});

describe("deleting", () => {
  it.each([
    ["the owner, a Child", actor("owner", "edit"), shared, true],
    ["the owner of a private event", actor("owner", "edit"), ownPrivate, true],
    ["a Parent", actor("parent", "edit", "parent"), shared, true],
    ["an admin", actor("admin", "edit", "parent", true), shared, true],
    ["another Child with edit", actor("sibling", "edit"), shared, false],
    ["the owner with view", actor("owner", "view"), shared, false],
    ["a Parent with view", actor("parent", "view", "parent"), shared, false],
    ["an admin with none", actor("admin", "none", "parent", true), shared, false],
    ["a Parent, of another's private event", actor("parent", "edit", "parent"), ownPrivate, false],
  ] as const)("by %s: %s", (_who, member, event, allowed) => {
    expect(mayDelete(member, event)).toBe(allowed);
  });
});

describe("taking part", () => {
  it.each([
    ["none", false],
    ["view", true],
    ["edit", true],
  ] as const)("with %s: %s", (permission, allowed) => {
    expect(mayTakePart(permission)).toBe(allowed);
  });
});

describe("commenting and setting one's own reminders", () => {
  it.each(permissions)("needs view, alike for every role, with %s", (permission) => {
    const allowed = permission !== "none";
    for (const [, role, isAdmin] of kinds) {
      for (const memberId of ["owner", "other"]) {
        const member = actor(memberId, permission, role, isAdmin);
        expect(mayComment(member, shared)).toBe(allowed);
        expect(maySetOwnReminders(member, shared)).toBe(allowed);
      }
      const owner = actor("owner", permission, role, isAdmin);
      expect(mayComment(owner, ownPrivate)).toBe(allowed);
      expect(maySetOwnReminders(owner, ownPrivate)).toBe(allowed);
    }
  });
});
