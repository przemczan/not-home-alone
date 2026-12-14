import { describe, expect, it } from "vitest";
import { newChecklistItem, tick, type ChecklistItem } from "./checklist-item.ts";
import { newNote, type Note } from "./note.ts";
import {
  contentChanged,
  firstKeptNumber,
  foldsInto,
  recordedSave,
  restoredChecklist,
  restoredNote,
  restoreVersion,
  snapshotOf,
  VERSION_FOLD_MS,
  type NoteSnapshot,
  type NoteVersion,
} from "./note-version.ts";

const at = new Date("2026-03-01T09:00:00.000Z");
const noteOf = { familyId: "family", noteId: "note" };

function note(title = "Shopping", text = "Milk"): Note {
  return newNote({
    id: "note",
    familyId: "family",
    ownerId: "owner",
    content: { title, text },
    at,
  });
}

function item(id: string, position: number, text = id, indent = 0): ChecklistItem {
  return {
    ...newChecklistItem({ id, familyId: "family", noteId: "note", text, indent, by: "owner", at }),
    position,
  };
}

function snapshot(overrides: Partial<NoteSnapshot> = {}): NoteSnapshot {
  return { title: "Shopping", text: "Milk", checklistItems: [], ...overrides };
}

function version(overrides: Partial<NoteVersion> = {}): NoteVersion {
  return {
    id: "v1",
    ...noteOf,
    number: 1,
    ...snapshot(),
    savedBy: "anna",
    firstSavedAt: at,
    savedAt: at,
    kind: "save",
    restoredFromNumber: null,
    ...overrides,
  };
}

function after(milliseconds: number): Date {
  return new Date(at.getTime() + milliseconds);
}

describe("a note's snapshot", () => {
  it("holds its title, text and items in order, with their ticks", () => {
    const ticked = tick(item("eggs", 1), "anna", at).item;
    expect(snapshotOf(note(), [ticked, item("bread", 0)])).toEqual({
      title: "Shopping",
      text: "Milk",
      checklistItems: [
        { id: "bread", text: "bread", indent: 0, position: 0, ticked: false },
        { id: "eggs", text: "eggs", indent: 0, position: 1, ticked: true },
      ],
    });
  });
});

describe("whether the content changed", () => {
  const items = snapshotOf(note(), [item("bread", 0), item("eggs", 1)]);

  it("is true with no version yet", () => {
    expect(contentChanged(undefined, items)).toBe(true);
  });

  it("is false for the same content", () => {
    expect(contentChanged(items, { ...items })).toBe(false);
  });

  it("ignores ticks", () => {
    const ticked = snapshotOf(note(), [tick(item("bread", 0), "anna", at).item, item("eggs", 1)]);
    expect(contentChanged(items, ticked)).toBe(false);
  });

  it.each([
    ["the title", snapshotOf(note("Groceries"), [item("bread", 0), item("eggs", 1)])],
    ["the text", snapshotOf(note("Shopping", "Butter"), [item("bread", 0), item("eggs", 1)])],
    ["an item's text", snapshotOf(note(), [item("bread", 0, "Rye"), item("eggs", 1)])],
    ["an item's indent", snapshotOf(note(), [item("bread", 0), item("eggs", 1, "eggs", 1)])],
    ["the items' order", snapshotOf(note(), [item("eggs", 0), item("bread", 1)])],
    ["an item added", snapshotOf(note(), [item("bread", 0), item("eggs", 1), item("jam", 2)])],
    ["an item deleted", snapshotOf(note(), [item("bread", 0)])],
  ])("is true for a change of %s", (_change, changed) => {
    expect(contentChanged(items, changed)).toBe(true);
  });
});

describe("folding a save into the latest version", () => {
  it("folds the same member's save at 9:59 after the version's first save", () => {
    expect(foldsInto(version(), "anna", after(VERSION_FOLD_MS - 1000))).toBe(true);
  });

  it("doesn't fold at 10:00", () => {
    expect(foldsInto(version(), "anna", after(VERSION_FOLD_MS))).toBe(false);
  });

  it("counts the 10 minutes from the first save, not the last", () => {
    const folded = version({ savedAt: after(VERSION_FOLD_MS - 1000) });
    expect(foldsInto(folded, "anna", after(VERSION_FOLD_MS + 1000))).toBe(false);
  });

  it("doesn't fold another member's save", () => {
    expect(foldsInto(version(), "bart", after(1000))).toBe(false);
  });

  it("doesn't fold into a restore", () => {
    const restore = version({ kind: "restore", restoredFromNumber: 1 });
    expect(foldsInto(restore, "anna", after(1000))).toBe(false);
  });

  it("doesn't fold with no version yet", () => {
    expect(foldsInto(undefined, "anna", at)).toBe(false);
  });
});

/** A save by `by`, `milliseconds` after `at`, which takes the id `v2` if it adds a version. */
function details(by: string, milliseconds: number) {
  return { id: "v2", by, at: after(milliseconds) };
}

describe("recording a save", () => {
  it("makes version 1 of a new note", () => {
    expect(recordedSave(undefined, noteOf, snapshot(), { id: "v1", by: "anna", at })).toEqual({
      change: "added",
      version: version(),
    });
  });

  it("records nothing when the content is the latest version's", () => {
    expect(recordedSave(version(), noteOf, snapshot(), details("bart", 1000))).toEqual({
      change: "none",
    });
  });

  it("updates the latest version for the same member within 10 minutes, keeping its number", () => {
    const changed = snapshot({ text: "Milk and eggs" });
    expect(recordedSave(version(), noteOf, changed, details("anna", 60_000))).toEqual({
      change: "folded",
      version: version({ text: "Milk and eggs", savedAt: after(60_000) }),
    });
  });

  it("adds the next version for another member", () => {
    const changed = snapshot({ text: "Milk and eggs" });
    expect(recordedSave(version({ number: 7 }), noteOf, changed, details("bart", 1000))).toEqual({
      change: "added",
      version: version({
        id: "v2",
        number: 8,
        text: "Milk and eggs",
        savedBy: "bart",
        firstSavedAt: after(1000),
        savedAt: after(1000),
      }),
    });
  });

  it("adds a version after a restore, even by the member who restored", () => {
    const restore = version({ kind: "restore", restoredFromNumber: 1, number: 2 });
    const recorded = recordedSave(restore, noteOf, snapshot({ text: "Eggs" }), details("anna", 1));
    expect(recorded).toMatchObject({ change: "added", version: { number: 3, kind: "save" } });
  });
});

describe("restoring a version", () => {
  it("adds a restore version naming the version it restored, after the latest", () => {
    const restored = version({ number: 3, title: "Old", text: "Old text" });
    const latest = version({ id: "v9", number: 9 });
    expect(restoreVersion(latest, restored, { id: "v10", by: "bart", at: after(1000) })).toEqual(
      version({
        id: "v10",
        number: 10,
        title: "Old",
        text: "Old text",
        savedBy: "bart",
        firstSavedAt: after(1000),
        savedAt: after(1000),
        kind: "restore",
        restoredFromNumber: 3,
      }),
    );
  });

  it("gives the note the version's title and text, one version higher, saved by the restorer", () => {
    const restored = restoredNote(
      note(),
      snapshot({ title: "Old", text: "Old text" }),
      "bart",
      after(1),
    );
    expect(restored).toMatchObject({
      title: "Old",
      text: "Old text",
      version: 2,
      updatedBy: "bart",
      updatedAt: after(1),
    });
  });

  it("keeps the current tick of an item still there and gives a returning item its old tick", () => {
    const stillTicked = tick(item("bread", 0), "anna", at).item;
    const old = version({
      checklistItems: [
        { id: "jam", text: "Jam", indent: 1, position: 0, ticked: true },
        { id: "bread", text: "Rye", indent: 0, position: 1, ticked: false },
        { id: "eggs", text: "Eggs", indent: 0, position: 2, ticked: false },
      ],
    });
    const items = restoredChecklist([stillTicked, item("butter", 1)], old, "bart", after(1));
    expect(
      items.map(({ id, text, indent, position, ticked }) => ({
        id,
        text,
        indent,
        position,
        ticked,
      })),
    ).toEqual([
      { id: "jam", text: "Jam", indent: 1, position: 0, ticked: { by: "bart", at: after(1) } },
      { id: "bread", text: "Rye", indent: 0, position: 1, ticked: { by: "anna", at } },
      { id: "eggs", text: "Eggs", indent: 0, position: 2, ticked: null },
    ]);
    expect(items[1]).toMatchObject({ addedBy: "owner", updatedBy: "bart", updatedAt: after(1) });
  });
});

describe("pruning", () => {
  it("keeps every version up to 20", () => {
    expect(firstKeptNumber(1)).toBe(1);
    expect(firstKeptNumber(20)).toBe(1);
  });

  it("keeps the newest 20 by number", () => {
    expect(firstKeptNumber(21)).toBe(2);
    expect(firstKeptNumber(57)).toBe(38);
  });
});
