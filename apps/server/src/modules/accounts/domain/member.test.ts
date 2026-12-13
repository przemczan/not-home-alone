import { describe, expect, it } from "vitest";
import {
  mayAdd,
  mayInvite,
  mayManage,
  mayMarkAdmin,
  memberState,
  newMember,
  type ManagedMember,
  type Member,
  type MemberManager,
} from "./member.ts";

const admin: MemberManager = { memberId: "admin", role: "parent", isAdmin: true };
const parent: MemberManager = { memberId: "parent", role: "parent", isAdmin: false };
const child: MemberManager = { memberId: "child", role: "child", isAdmin: false };

const anotherParent: ManagedMember = { id: "another-parent", role: "parent" };
const anotherAdmin: ManagedMember = { id: "another-admin", role: "parent" };
const anotherChild: ManagedMember = { id: "another-child", role: "child" };

describe("mayManage", () => {
  it("lets a Parent manage a Child", () => {
    expect(mayManage(parent, anotherChild)).toBe(true);
  });

  it("lets an admin manage a Child, a Parent and another admin", () => {
    expect(mayManage(admin, anotherChild)).toBe(true);
    expect(mayManage(admin, anotherParent)).toBe(true);
    expect(mayManage(admin, anotherAdmin)).toBe(true);
  });

  it("refuses a Parent who isn't an admin acting on another Parent", () => {
    expect(mayManage(parent, anotherParent)).toBe(false);
  });

  it("refuses a Child acting on anyone", () => {
    expect(mayManage(child, anotherChild)).toBe(false);
    expect(mayManage(child, anotherParent)).toBe(false);
    expect(mayManage({ ...child, isAdmin: true }, anotherChild)).toBe(false);
  });

  it("refuses anyone acting on themselves, an admin too", () => {
    expect(mayManage(admin, { id: admin.memberId, role: "parent" })).toBe(false);
    expect(mayManage(parent, { id: parent.memberId, role: "parent" })).toBe(false);
  });
});

describe("mayMarkAdmin", () => {
  it("lets an admin mark or unmark a Parent, themselves included", () => {
    expect(mayMarkAdmin(admin, anotherParent)).toBe(true);
    expect(mayMarkAdmin(admin, { id: admin.memberId, role: "parent" })).toBe(true);
  });

  it("refuses marking a Child", () => {
    expect(mayMarkAdmin(admin, anotherChild)).toBe(false);
  });

  it("refuses a Parent who isn't an admin, and a Child", () => {
    expect(mayMarkAdmin(parent, anotherParent)).toBe(false);
    expect(mayMarkAdmin(child, anotherParent)).toBe(false);
  });
});

describe("mayInvite", () => {
  it("lets only an admin invite", () => {
    expect(mayInvite(admin)).toBe(true);
    expect(mayInvite(parent)).toBe(false);
    expect(mayInvite(child)).toBe(false);
    expect(mayInvite({ role: "child", isAdmin: true })).toBe(false);
  });
});

describe("mayAdd", () => {
  it("lets an admin add a Parent or a Child, a Parent only a Child, a Child no one", () => {
    expect(mayAdd(admin, "parent")).toBe(true);
    expect(mayAdd(admin, "child")).toBe(true);
    expect(mayAdd(parent, "parent")).toBe(false);
    expect(mayAdd(parent, "child")).toBe(true);
    expect(mayAdd(child, "child")).toBe(false);
  });
});

describe("memberState", () => {
  const member: Member = {
    ...newMember({
      id: "member",
      familyId: "family",
      username: "ola",
      displayName: "Ola",
      role: "child",
      isAdmin: false,
      passwordHash: null,
      createdAt: new Date(0),
      colour: "red",
    }),
  };

  it("is set-up pending without a password, active with one, disabled once disabled", () => {
    const none = { password: false, others: 0 };
    const password = { password: true, others: 0 };
    expect(memberState(member, none)).toBe("setup-pending");
    expect(memberState(member, password)).toBe("active");
    expect(memberState({ ...member, disabledAt: new Date(0) }, password)).toBe("disabled");
    expect(memberState({ ...member, disabledAt: new Date(0) }, none)).toBe("disabled");
  });

  it("is active without a password but with another way of signing in", () => {
    expect(memberState(member, { password: false, others: 1 })).toBe("active");
  });

  it("starts a new member with no password change required and not disabled", () => {
    expect(member).toMatchObject({ passwordChangeRequired: false, disabledAt: null });
  });
});
