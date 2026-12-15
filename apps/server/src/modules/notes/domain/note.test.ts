import { describe, expect, it } from "vitest";
import { InvalidNote, NoteNotFound, NoteSavedSince } from "./errors.ts";
import {
  canDelete,
  canSee,
  canShare,
  newNote,
  recoloured,
  saved,
  seenBy,
  withSharing,
  type Note,
  type NoteMember,
} from "./note.ts";

const at = new Date("2026-03-01T09:00:00.000Z");
const later = new Date(at.getTime() + 1000);

const owner: NoteMember = { memberId: "owner", role: "child", isAdmin: false };
const child: NoteMember = { memberId: "child", role: "child", isAdmin: false };
const parent: NoteMember = { memberId: "parent", role: "parent", isAdmin: false };
const admin: NoteMember = { memberId: "admin", role: "parent", isAdmin: true };

function note(title = "Groceries", text = ""): Note {
  return newNote({
    id: "note",
    familyId: "family",
    ownerId: owner.memberId,
    content: { title, text },
    at,
  });
}

describe("a note", () => {
  it("is made private, owned and last saved by its maker, its title trimmed", () => {
    expect(note(" Groceries ", "milk")).toEqual({
      id: "note",
      familyId: "family",
      ownerId: "owner",
      title: "Groceries",
      text: "milk",
      shared: false,
      createdAt: at,
      updatedAt: at,
      updatedBy: "owner",
      colour: null,
      version: 1,
    });
  });

  it("has a title or some text, never both empty", () => {
    expect(note("", "milk").title).toBe("");
    expect(note("Groceries", "").text).toBe("");
    expect(() => note("  ", "")).toThrow(InvalidNote);
    expect(() => note("", " \n ")).toThrow(InvalidNote);
  });

  it("may have neither a title nor text when it is made with checklist items", () => {
    const made = newNote({
      id: "note",
      familyId: "family",
      ownerId: owner.memberId,
      content: { title: " ", text: "" },
      hasChecklist: true,
      at,
    });
    expect(made.title).toBe("");
  });

  it("keeps its title to 200 characters once trimmed, and its text to 100,000", () => {
    expect(note(` ${"x".repeat(200)} `).title).toHaveLength(200);
    expect(() => note("x".repeat(201))).toThrow(InvalidNote);
    expect(note("", "x".repeat(100_000)).text).toHaveLength(100_000);
    expect(() => note("", "x".repeat(100_001))).toThrow(InvalidNote);
  });

  it("is saved under the same rules, naming who saved it, one version higher", () => {
    const made = note();
    expect(saved(made, { title: " Shop ", text: "eggs" }, 1, "child", later)).toEqual({
      ...made,
      title: "Shop",
      text: "eggs",
      updatedAt: later,
      updatedBy: "child",
      version: 2,
    });
    expect(() => saved(made, { title: "", text: "" }, 1, "child", later)).toThrow(InvalidNote);
  });

  it("refuses a save started from any version but the note's own", () => {
    const savedOnce = saved(note(), { title: "Shop", text: "" }, 1, "child", later);
    expect(() => saved(savedOnce, { title: "Mine", text: "" }, 1, "owner", later)).toThrow(
      NoteSavedSince,
    );
    expect(() => saved(savedOnce, { title: "Mine", text: "" }, 3, "owner", later)).toThrow(
      NoteSavedSince,
    );
    expect(saved(savedOnce, { title: "Mine", text: "" }, 2, "owner", later).version).toBe(3);
  });

  it("is shared and made private again, keeping who saved it last and when", () => {
    const made = note();
    const shared = withSharing(made, true);
    expect(shared).toEqual({ ...made, shared: true });
    expect(withSharing(shared, false)).toEqual(made);
  });
});

describe("who sees a note", () => {
  it("is its owner alone while it is private, never a Parent or an admin", () => {
    const made = note();
    expect(canSee(made, owner)).toBe(true);
    for (const other of [child, parent, admin]) expect(canSee(made, other)).toBe(false);
    expect(() => seenBy(made, parent)).toThrow(NoteNotFound);
    expect(seenBy(made, owner)).toBe(made);
  });

  it("is everyone once it is shared", () => {
    const shared = withSharing(note(), true);
    for (const member of [owner, child, parent, admin]) expect(canSee(shared, member)).toBe(true);
  });

  it("is nobody for a note that doesn't exist", () => {
    expect(() => seenBy(undefined, owner)).toThrow(NoteNotFound);
  });
});

describe("who shares a note", () => {
  it("is its owner alone", () => {
    const shared = withSharing(note(), true);
    expect(canShare(shared, owner)).toBe(true);
    for (const other of [child, parent, admin]) expect(canShare(shared, other)).toBe(false);
  });
});

describe("who deletes a note", () => {
  it("is its owner, private or shared", () => {
    expect(canDelete(note(), owner)).toBe(true);
    expect(canDelete(withSharing(note(), true), owner)).toBe(true);
  });

  it("is a Parent or an admin once it is shared, never a Child", () => {
    const shared = withSharing(note(), true);
    expect(canDelete(shared, parent)).toBe(true);
    expect(canDelete(shared, admin)).toBe(true);
    expect(canDelete(shared, child)).toBe(false);
  });

  it("is nobody else while it is private", () => {
    for (const other of [child, parent, admin]) expect(canDelete(note(), other)).toBe(false);
  });
});

describe("a note's colour", () => {
  it("starts with none, and changes for everyone without changing last updated", () => {
    const made = note();
    expect(made.colour).toBeNull();

    const coloured = recoloured(
      saved(made, { title: "A", text: "" }, 1, child.memberId, later),
      "teal",
    );

    expect(coloured.colour).toBe("teal");
    expect(coloured.updatedAt).toEqual(later);
    expect(coloured.updatedBy).toBe(child.memberId);
    expect(recoloured(coloured, null).colour).toBeNull();
  });

  it("is one of the member colours", () => {
    expect(() => recoloured(note(), "black")).toThrow(InvalidNote);
  });
});
