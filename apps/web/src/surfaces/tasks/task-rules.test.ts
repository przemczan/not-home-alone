import { describe, expect, it } from "vitest";
import {
  mayApprove,
  mayDelete,
  mayDeleteComment,
  mayEdit,
  mayMarkDone,
  maySetPoints,
  mayShare,
  mayTickSteps,
  mayUndoDone,
  type TaskViewer,
} from "./task-rules.ts";

const ME = "me";
const OTHER = "other";

const viewer = (overrides: Partial<TaskViewer> = {}): TaskViewer => ({
  memberId: ME,
  role: "child",
  isAdmin: false,
  permission: "view",
  ...overrides,
});

const task = (
  overrides: Partial<Parameters<typeof mayMarkDone>[1]> = {},
): Parameters<typeof mayMarkDone>[1] => ({
  assigneeId: ME,
  ownerId: OTHER,
  private: false,
  status: "open",
  doneBy: null,
  points: 0,
  pointsAdded: 0,
  ...overrides,
});

describe("marking done", () => {
  it("needs view on a task given to me or to anyone, and edit on another's", () => {
    expect(mayMarkDone(viewer(), task())).toBe(true);
    expect(mayMarkDone(viewer(), task({ assigneeId: null }))).toBe(true);
    expect(mayMarkDone(viewer(), task({ assigneeId: OTHER }))).toBe(false);
    expect(mayMarkDone(viewer({ permission: "edit" }), task({ assigneeId: OTHER }))).toBe(true);
  });

  it("is only for an open task", () => {
    expect(mayMarkDone(viewer({ permission: "edit" }), task({ status: "done" }))).toBe(false);
  });
});

describe("undoing done", () => {
  it("is for whoever marked a done task without points done, or a Parent", () => {
    expect(mayUndoDone(viewer(), task({ status: "done", doneBy: ME }))).toBe(true);
    expect(mayUndoDone(viewer(), task({ status: "done", doneBy: OTHER }))).toBe(false);
    expect(mayUndoDone(viewer({ role: "parent" }), task({ status: "done", doneBy: OTHER }))).toBe(
      true,
    );
  });

  it("is for whoever marked a waiting task done, or a Parent", () => {
    const waiting = task({ status: "waiting-for-approval", doneBy: ME, points: 10 });
    expect(mayUndoDone(viewer(), waiting)).toBe(true);
    expect(mayUndoDone(viewer(), { ...waiting, doneBy: OTHER })).toBe(false);
    expect(mayUndoDone(viewer({ role: "parent" }), { ...waiting, doneBy: OTHER })).toBe(true);
  });

  it("is for a Parent alone once the task's points were added", () => {
    const approved = task({ status: "done", doneBy: ME, points: 10, pointsAdded: 10 });
    expect(mayUndoDone(viewer(), approved)).toBe(false);
    expect(mayUndoDone(viewer({ permission: "edit" }), approved)).toBe(false);
    expect(mayUndoDone(viewer({ role: "parent" }), approved)).toBe(true);
  });

  it("is for whoever marked it done when its points weren't added, as while Rewards was off", () => {
    const doneWhileOff = task({ status: "done", doneBy: ME, points: 10, pointsAdded: 0 });
    expect(mayUndoDone(viewer(), doneWhileOff)).toBe(true);
    expect(mayUndoDone(viewer(), { ...doneWhileOff, doneBy: OTHER })).toBe(false);
  });

  it("is never for an open task", () => {
    expect(mayUndoDone(viewer({ role: "parent" }), task())).toBe(false);
    expect(mayUndoDone(viewer(), task({ doneBy: ME }))).toBe(false);
  });
});

describe("approval and points", () => {
  it("approves or sends back a waiting task, as a Parent alone", () => {
    const waiting = task({ status: "waiting-for-approval", doneBy: OTHER, points: 5 });
    expect(mayApprove(viewer({ role: "parent" }), waiting)).toBe(true);
    expect(mayApprove(viewer({ permission: "edit", isAdmin: true }), waiting)).toBe(false);
    expect(mayApprove(viewer({ role: "parent" }), task({ points: 5 }))).toBe(false);
    expect(mayApprove(viewer({ role: "parent" }), task({ status: "done", points: 5 }))).toBe(false);
  });

  it("sets points as a Parent, never on a private or done task", () => {
    expect(maySetPoints(viewer({ role: "parent" }), { private: false })).toBe(true);
    expect(maySetPoints(viewer({ role: "parent" }), task({ status: "waiting-for-approval" }))).toBe(
      true,
    );
    expect(maySetPoints(viewer({ role: "parent" }), { private: true })).toBe(false);
    expect(maySetPoints(viewer({ role: "parent" }), task({ status: "done" }))).toBe(false);
    expect(maySetPoints(viewer({ permission: "edit" }), { private: false })).toBe(false);
  });
});

describe("ticking steps", () => {
  it("needs view on a task given to me, and edit on any other, anyone's included", () => {
    expect(mayTickSteps(viewer(), task())).toBe(true);
    expect(mayTickSteps(viewer(), task({ assigneeId: null }))).toBe(false);
    expect(mayTickSteps(viewer(), task({ assigneeId: OTHER }))).toBe(false);
    expect(mayTickSteps(viewer({ permission: "edit" }), task({ assigneeId: OTHER }))).toBe(true);
  });
});

describe("editing, sharing and deleting", () => {
  it("edits with edit alone", () => {
    expect(mayEdit(viewer())).toBe(false);
    expect(mayEdit(viewer({ permission: "edit" }))).toBe(true);
  });

  it("shares the owner's own private task, with edit", () => {
    const mine = task({ private: true, ownerId: ME });
    expect(mayShare(viewer({ permission: "edit" }), mine)).toBe(true);
    expect(mayShare(viewer(), mine)).toBe(false);
    expect(mayShare(viewer({ permission: "edit" }), task({ ownerId: ME }))).toBe(false);
    expect(mayShare(viewer({ permission: "edit" }), task({ private: true }))).toBe(false);
  });

  it("deletes with edit, as the owner, a Parent or an admin", () => {
    expect(mayDelete(viewer({ permission: "edit" }), task({ ownerId: ME }))).toBe(true);
    expect(mayDelete(viewer({ permission: "edit" }), task())).toBe(false);
    expect(mayDelete(viewer({ permission: "edit", role: "parent" }), task())).toBe(true);
    expect(mayDelete(viewer({ permission: "edit", isAdmin: true }), task())).toBe(true);
    expect(mayDelete(viewer({ role: "parent" }), task({ ownerId: ME }))).toBe(false);
  });
});

describe("deleting a comment", () => {
  it("is for its author, a Parent or an admin", () => {
    expect(mayDeleteComment(viewer(), { authorId: ME })).toBe(true);
    expect(mayDeleteComment(viewer(), { authorId: OTHER })).toBe(false);
    expect(mayDeleteComment(viewer({ role: "parent" }), { authorId: OTHER })).toBe(true);
    expect(mayDeleteComment(viewer({ isAdmin: true }), { authorId: OTHER })).toBe(true);
  });
});
