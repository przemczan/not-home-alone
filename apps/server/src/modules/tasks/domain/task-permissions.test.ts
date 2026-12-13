import { describe, expect, it } from "vitest";
import { approve, markDone, newTask, type NewTaskDetails, type Task } from "./task.ts";
import {
  mayAdjustPoints,
  mayApprove,
  mayBuyReward,
  mayDecidePurchase,
  mayDelete,
  mayEdit,
  mayGive,
  mayMake,
  mayManageRewards,
  mayMarkDone,
  mayReadPointsOf,
  mayReadPurchaseOf,
  maySee,
  maySendBack,
  maySetPoints,
  mayShare,
  mayTickSteps,
  mayUndoDone,
  type TaskActor,
  type TaskPermission,
} from "./task-permissions.ts";

const at = new Date("2026-03-01T09:00:00.000Z");

function task(details: Partial<NewTaskDetails> = {}): Task {
  return newTask(
    { id: "task", familyId: "family", ownerId: "owner", stepId: () => "step" },
    { title: "Tidy up", ...details },
    at,
  );
}

function actor(
  memberId: string,
  permission: TaskPermission,
  role: TaskActor["role"] = "child",
  isAdmin = false,
): TaskActor {
  return { memberId, role, isAdmin, permission };
}

const permissions: readonly TaskPermission[] = ["view", "edit"];

describe("seeing a task", () => {
  it("is for everyone on a shared task", () => {
    expect(maySee(actor("someone", "view"), task())).toBe(true);
  });

  it("is for the owner alone on a private task, never a Parent or an admin", () => {
    const own = task({ private: true });
    expect(maySee(actor("owner", "view"), own)).toBe(true);
    expect(maySee(actor("parent", "edit", "parent"), own)).toBe(false);
    expect(maySee(actor("admin", "edit", "parent", true), own)).toBe(false);
  });

  it("refuses everything on another member's private task", () => {
    const own = task({ private: true });
    const admin = actor("admin", "edit", "parent", true);
    expect(mayEdit(admin, own)).toBe(false);
    expect(mayGive(admin, own)).toBe(false);
    expect(mayShare(admin, own)).toBe(false);
    expect(mayMarkDone(admin, own)).toBe(false);
    expect(
      mayUndoDone(admin, markDone(own, { memberId: "owner", role: "child" }, "child", at).task),
    ).toBe(false);
    expect(mayApprove(admin, own)).toBe(false);
    expect(maySendBack(admin, own)).toBe(false);
    expect(mayTickSteps(admin, own)).toBe(false);
    expect(mayDelete(admin, own)).toBe(false);
  });
});

describe("making, editing and giving", () => {
  it.each(permissions)("needs edit, refusing %s alike for every role", (permission) => {
    for (const role of ["parent", "child"] as const) {
      const member = actor("owner", permission, role);
      const allowed = permission === "edit";
      expect(mayMake(member)).toBe(allowed);
      expect(mayEdit(member, task())).toBe(allowed);
      expect(mayGive(member, task())).toBe(allowed);
    }
  });
});

describe("sharing", () => {
  it("is for the owner with edit alone", () => {
    const own = task({ private: true });
    expect(mayShare(actor("owner", "edit"), own)).toBe(true);
    expect(mayShare(actor("owner", "view"), own)).toBe(false);
    expect(mayShare(actor("parent", "edit", "parent"), task())).toBe(false);
  });
});

describe("marking done", () => {
  it.each([
    ["given to the caller", "me", "view", true],
    ["given to the caller", "me", "edit", true],
    ["for anyone", null, "view", true],
    ["for anyone", null, "edit", true],
    ["given to another member", "other", "view", false],
    ["given to another member", "other", "edit", true],
  ] as const)("a task %s with %s: %s", (_what, assigneeId, permission, allowed) => {
    expect(mayMarkDone(actor("me", permission), task({ assigneeId }))).toBe(allowed);
  });

  it("is refused with none", () => {
    expect(mayMarkDone(actor("me", "none"), task({ assigneeId: "me" }))).toBe(false);
  });
});

function doneBy(memberId: string, points = 0): Task {
  return markDone(task({ assigneeId: "child", points }), { memberId, role: "child" }, "child", at)
    .task;
}

describe("undoing done", () => {
  it("is for the marker or a Parent while it waits for approval", () => {
    const waiting = doneBy("child", 5);
    expect(waiting.status).toBe("waiting-for-approval");
    expect(mayUndoDone(actor("child", "view"), waiting)).toBe(true);
    expect(mayUndoDone(actor("parent", "view", "parent"), waiting)).toBe(true);
    expect(mayUndoDone(actor("sibling", "edit"), waiting)).toBe(false);
  });

  it("is a Parent's alone once the points were added, as undoing takes them back", () => {
    const approved = approve(doneBy("child", 5), "parent", at).task;
    expect(mayUndoDone(actor("child", "edit"), approved)).toBe(false);
    expect(mayUndoDone(actor("parent", "view", "parent"), approved)).toBe(true);
    expect(mayUndoDone(actor("parent", "none", "parent"), approved)).toBe(false);
  });

  it("is for the member who marked it done, with view", () => {
    expect(mayUndoDone(actor("child", "view"), doneBy("child"))).toBe(true);
    expect(mayUndoDone(actor("child", "none"), doneBy("child"))).toBe(false);
  });

  it("is for any Parent, with view", () => {
    expect(mayUndoDone(actor("parent", "view", "parent"), doneBy("child"))).toBe(true);
  });

  it("is refused to another Child, even with edit", () => {
    expect(mayUndoDone(actor("sibling", "edit"), doneBy("child"))).toBe(false);
  });
});

describe("ticking the checklist", () => {
  it.each([
    ["given to the caller", "me", "view", true],
    ["given to the caller", "me", "edit", true],
    ["for anyone", null, "view", false],
    ["for anyone", null, "edit", true],
    ["given to another member", "other", "view", false],
    ["given to another member", "other", "edit", true],
  ] as const)("on a task %s with %s: %s", (_what, assigneeId, permission, allowed) => {
    expect(mayTickSteps(actor("me", permission), task({ assigneeId }))).toBe(allowed);
  });
});

describe("deleting", () => {
  it.each([
    ["the owner", actor("owner", "edit"), true],
    ["a Parent", actor("parent", "edit", "parent"), true],
    ["an admin", actor("admin", "edit", "parent", true), true],
    ["another Child", actor("sibling", "edit"), false],
    ["the owner with view", actor("owner", "view"), false],
    ["a Parent with view", actor("parent", "view", "parent"), false],
  ] as const)("by %s: %s", (_who, member, allowed) => {
    expect(mayDelete(member, task())).toBe(allowed);
  });
});

describe("approval and points", () => {
  it("approving and sending back are a Parent's, with view", () => {
    for (const allowed of [mayApprove, maySendBack]) {
      expect(allowed(actor("parent", "view", "parent"), task())).toBe(true);
      expect(allowed(actor("parent", "none", "parent"), task())).toBe(false);
      expect(allowed(actor("child", "edit"), task())).toBe(false);
    }
  });

  it("setting points is a Parent's, with edit", () => {
    expect(maySetPoints(actor("parent", "edit", "parent"))).toBe(true);
    expect(maySetPoints(actor("parent", "view", "parent"))).toBe(false);
    expect(maySetPoints(actor("child", "edit"))).toBe(false);
  });

  it("changing points by hand is a Parent's, with view", () => {
    expect(mayAdjustPoints(actor("parent", "view", "parent"))).toBe(true);
    expect(mayAdjustPoints(actor("parent", "none", "parent"))).toBe(false);
    expect(mayAdjustPoints(actor("child", "edit"))).toBe(false);
  });

  it("a member reads their own points, a Parent anyone's", () => {
    expect(mayReadPointsOf(actor("child", "view"), "child")).toBe(true);
    expect(mayReadPointsOf(actor("child", "edit"), "sibling")).toBe(false);
    expect(mayReadPointsOf(actor("child", "none"), "child")).toBe(false);
    expect(mayReadPointsOf(actor("parent", "view", "parent"), "child")).toBe(true);
  });
});

describe("rewards", () => {
  it("making, changing and deleting them, and deciding a purchase, are a Parent's, with view", () => {
    for (const allowed of [mayManageRewards, mayDecidePurchase]) {
      expect(allowed(actor("parent", "view", "parent"))).toBe(true);
      expect(allowed(actor("parent", "none", "parent"))).toBe(false);
      expect(allowed(actor("child", "edit"))).toBe(false);
    }
  });

  it("any member with view buys one", () => {
    expect(mayBuyReward(actor("child", "view"))).toBe(true);
    expect(mayBuyReward(actor("parent", "view", "parent"))).toBe(true);
    expect(mayBuyReward(actor("child", "none"))).toBe(false);
  });

  it("a member sees their own purchases, a Parent anyone's", () => {
    expect(mayReadPurchaseOf(actor("child", "view"), "child")).toBe(true);
    expect(mayReadPurchaseOf(actor("child", "edit"), "sibling")).toBe(false);
    expect(mayReadPurchaseOf(actor("child", "none"), "child")).toBe(false);
    expect(mayReadPurchaseOf(actor("parent", "view", "parent"), "child")).toBe(true);
  });
});
