import { describe, expect, it } from "vitest";
import {
  mayDelete,
  mayEdit,
  mayMarkDone,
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
  it("is for whoever marked it done, or a Parent", () => {
    expect(mayUndoDone(viewer(), task({ status: "done", doneBy: ME }))).toBe(true);
    expect(mayUndoDone(viewer(), task({ status: "done", doneBy: OTHER }))).toBe(false);
    expect(mayUndoDone(viewer({ role: "parent" }), task({ status: "done", doneBy: OTHER }))).toBe(
      true,
    );
  });

  it("is only for a done task", () => {
    expect(mayUndoDone(viewer({ role: "parent" }), task())).toBe(false);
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
