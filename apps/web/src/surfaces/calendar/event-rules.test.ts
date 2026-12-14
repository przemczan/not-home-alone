import { describe, expect, it } from "vitest";
import { mayDelete, mayDeleteComment, mayEdit, mayShare, type EventViewer } from "./event-rules.ts";

const ME = "me";
const OTHER = "other";

const viewer = (overrides: Partial<EventViewer> = {}): EventViewer => ({
  memberId: ME,
  role: "child",
  isAdmin: false,
  permission: "view",
  ...overrides,
});

const shared = { ownerId: OTHER, private: false };
const mine = { ownerId: ME, private: false };

describe("making and changing", () => {
  it("needs edit", () => {
    expect(mayEdit(viewer({ permission: "edit" }))).toBe(true);
    expect(mayEdit(viewer())).toBe(false);
  });
});

describe("deleting", () => {
  it("is for the owner, a Parent or an admin, with edit", () => {
    expect(mayDelete(viewer({ permission: "edit" }), mine)).toBe(true);
    expect(mayDelete(viewer({ permission: "edit", role: "parent" }), shared)).toBe(true);
    expect(mayDelete(viewer({ permission: "edit", isAdmin: true }), shared)).toBe(true);
    expect(mayDelete(viewer({ permission: "edit" }), shared)).toBe(false);
    expect(mayDelete(viewer({ role: "parent" }), shared)).toBe(false);
    expect(mayDelete(viewer(), mine)).toBe(false);
  });
});

describe("sharing", () => {
  it("is for the owner of a private event, with edit", () => {
    expect(mayShare(viewer({ permission: "edit" }), { ...mine, private: true })).toBe(true);
    expect(mayShare(viewer({ permission: "edit" }), mine)).toBe(false);
    expect(mayShare(viewer(), { ...mine, private: true })).toBe(false);
    expect(
      mayShare(viewer({ permission: "edit", role: "parent" }), { ...shared, private: true }),
    ).toBe(false);
  });
});

describe("deleting a comment", () => {
  it("is for its author, a Parent or an admin, whatever their permission", () => {
    expect(mayDeleteComment(viewer(), { authorId: ME })).toBe(true);
    expect(mayDeleteComment(viewer({ role: "parent" }), { authorId: OTHER })).toBe(true);
    expect(mayDeleteComment(viewer({ isAdmin: true }), { authorId: OTHER })).toBe(true);
    expect(mayDeleteComment(viewer({ permission: "edit" }), { authorId: OTHER })).toBe(false);
  });
});
