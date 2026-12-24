import { describe, expect, it } from "vitest";
import type { EventViewer } from "./event-rules.ts";
import {
  mayManageOutsideCalendars,
  mayRemove,
  mayReplaceLink,
  mayShareOutsideCalendar,
} from "./outside-calendar-rules.ts";

const ME = "me";

const viewer = (overrides: Partial<EventViewer> = {}): EventViewer => ({
  memberId: ME,
  role: "child",
  isAdmin: false,
  permission: "edit",
  ...overrides,
});

const calendarOf = (memberId: string, facts: { private?: boolean; removed?: boolean } = {}) => ({
  owner: { memberId, displayName: "Tomek", removed: facts.removed ?? false },
  private: facts.private ?? false,
});

const mine = calendarOf(ME);
const anothers = calendarOf("other");
const leavers = calendarOf("other", { removed: true });

describe("outside calendar rules", () => {
  it("offers nothing to a member with view only, their own calendar included", () => {
    const viewOnly = viewer({ permission: "view", role: "parent" });
    expect(mayManageOutsideCalendars(viewOnly)).toBe(false);
    expect(mayReplaceLink(viewOnly, mine)).toBe(false);
    expect(mayRemove(viewOnly, mine)).toBe(false);
    expect(mayShareOutsideCalendar(viewOnly, calendarOf(ME, { private: true }))).toBe(false);
  });

  it("leaves the link to the owner, then to a Parent or an admin once they have left", () => {
    expect(mayReplaceLink(viewer(), mine)).toBe(true);
    expect(mayReplaceLink(viewer({ role: "parent", isAdmin: true }), anothers)).toBe(false);
    expect(mayReplaceLink(viewer({ role: "parent" }), leavers)).toBe(true);
    expect(mayReplaceLink(viewer({ isAdmin: true }), leavers)).toBe(true);
    expect(mayReplaceLink(viewer(), leavers)).toBe(false);
  });

  it("lets the owner, a Parent or an admin remove one", () => {
    expect(mayRemove(viewer(), mine)).toBe(true);
    expect(mayRemove(viewer({ role: "parent" }), anothers)).toBe(true);
    expect(mayRemove(viewer({ isAdmin: true }), anothers)).toBe(true);
    expect(mayRemove(viewer(), anothers)).toBe(false);
  });

  it("offers sharing for the owner's private one alone", () => {
    expect(mayShareOutsideCalendar(viewer(), calendarOf(ME, { private: true }))).toBe(true);
    expect(mayShareOutsideCalendar(viewer(), mine)).toBe(false);
  });
});
