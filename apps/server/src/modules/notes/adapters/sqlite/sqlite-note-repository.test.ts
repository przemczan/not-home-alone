import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase, temporaryFileStorage } from "../../../../test-support/test-app.ts";
import { newNote, withSharing, type Note } from "../../domain/note.ts";
import { notesModule } from "../../index.ts";
import { SqliteNoteRepository } from "./sqlite-note-repository.ts";

const databases: Database[] = [];

afterEach(() => {
  for (const opened of databases.splice(0)) opened.sqlite.close();
});

function openDatabase(): Database {
  const opened = migratedDatabase();
  databases.push(opened);
  return opened;
}

interface FamilyRows {
  readonly familyId: string;
  readonly ownerId: string;
  readonly otherId: string;
}

/** A family with two members, inserted directly. */
function familyWithMembers({ sqlite }: Database, username: string): FamilyRows {
  const at = Date.now();
  const rows = { familyId: randomUUID(), ownerId: randomUUID(), otherId: randomUUID() };
  sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(rows.familyId, at);
  const member = sqlite.prepare(
    "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, 'Someone', 'parent', 0, ?, 'red')",
  );
  member.run(rows.ownerId, rows.familyId, `${username}-owner`, at);
  member.run(rows.otherId, rows.familyId, `${username}-other`, at);
  return rows;
}

function noteOf(
  rows: FamilyRows,
  details: { readonly ownerId: string; readonly title: string; readonly at: number },
  text = "",
): Note {
  return newNote({
    id: randomUUID(),
    familyId: rows.familyId,
    ownerId: details.ownerId,
    content: { title: details.title, text },
    at: new Date(details.at),
  });
}

function titlesOf(notes: readonly { readonly title: string }[]): string[] {
  return notes.map((note) => note.title);
}

function countOf({ sqlite }: Database, familyId: string): number {
  return (
    sqlite
      .prepare<[string], { n: number }>("SELECT count(*) AS n FROM notes WHERE family_id = ?")
      .get(familyId)?.n ?? 0
  );
}

async function definitionOn(opened: Database): Promise<ModuleDefinition> {
  const storage = await temporaryFileStorage(opened);
  onTestFinished(() => storage.close());
  return notesModule({
    database: opened,
    clock: new FakeClock(),
    liveEvents: { publish: () => undefined },
    files: storage.files,
    notifications: { notify: async () => undefined, withdraw: () => undefined },
    reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
  });
}

describe("the notes' migration", () => {
  it("makes the table on an empty database, each index led by family_id", () => {
    const { sqlite } = openDatabase();
    const indexes = sqlite
      .prepare<[], { name: string; origin: string }>("PRAGMA index_list('notes')")
      .all()
      .filter((index) => index.origin === "c");
    expect(indexes.map((index) => index.name).toSorted()).toEqual([
      "notes_family_owner_idx",
      "notes_family_updated_idx",
    ]);
    for (const index of indexes) {
      const [first] = sqlite
        .prepare<[], { name: string }>(`PRAGMA index_info('${index.name}')`)
        .all();
      expect(first?.name, index.name).toBe("family_id");
    }
  });
});

describe("the note repository", () => {
  it("lists the member's own notes and the shared ones, last updated first, with a preview", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db);
    const own = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 }, "x".repeat(300));
    const theirsPrivate = noteOf(rows, { ownerId: rows.otherId, title: "Theirs", at: 3000 });
    const theirsShared = withSharing(
      noteOf(rows, { ownerId: rows.otherId, title: "Shared", at: 2000 }, "short"),
      true,
    );
    for (const note of [own, theirsPrivate, theirsShared]) notes.add(note);

    const listed = notes.listSeenBy(rows.familyId, rows.ownerId);

    expect(titlesOf(listed)).toEqual(["Shared", "Own"]);
    expect(listed[0]).toStrictEqual({
      id: theirsShared.id,
      familyId: rows.familyId,
      ownerId: rows.otherId,
      title: "Shared",
      shared: true,
      createdAt: new Date(2000),
      updatedAt: new Date(2000),
      updatedBy: rows.otherId,
      preview: "short",
    });
    expect(listed[1]?.preview).toBe("x".repeat(280));
    expect(titlesOf(notes.listSeenBy(rows.familyId, rows.otherId))).toEqual(["Theirs", "Shared"]);
  });

  it("never reads or changes another family's notes", () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const notes = new SqliteNoteRepository(opened.db);
    const theirNote = withSharing(
      noteOf(theirs, { ownerId: theirs.ownerId, title: "Theirs", at: 1000 }),
      true,
    );
    notes.add(theirNote);

    expect(notes.listSeenBy(ours.familyId, ours.ownerId)).toEqual([]);
    expect(notes.find(ours.familyId, theirNote.id)).toBeUndefined();
    notes.update({ ...theirNote, familyId: ours.familyId, title: "Changed" });
    notes.delete(ours.familyId, theirNote.id);
    expect(notes.find(theirs.familyId, theirNote.id)).toEqual(theirNote);
  });

  it("finds any note of the family by id, private or shared, and saves and deletes it", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 }, "text");
    notes.add(note);
    expect(notes.find(rows.familyId, note.id)).toEqual(note);

    const changed: Note = {
      ...note,
      title: "Changed",
      text: "more",
      shared: true,
      updatedAt: new Date(2000),
      updatedBy: rows.otherId,
    };
    notes.update(changed);
    expect(notes.find(rows.familyId, note.id)).toEqual(changed);

    notes.delete(rows.familyId, note.id);
    expect(notes.find(rows.familyId, note.id)).toBeUndefined();
  });
});

describe("the module's data handlers", () => {
  it("delete a removed member's private notes only, keeping their shared ones", async () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db);
    const kept = withSharing(
      noteOf(rows, { ownerId: rows.ownerId, title: "Shared", at: 1000 }),
      true,
    );
    const others = noteOf(rows, { ownerId: rows.otherId, title: "Other's", at: 1000 });
    for (const note of [
      kept,
      others,
      noteOf(rows, { ownerId: rows.ownerId, title: "Private", at: 1000 }),
    ]) {
      notes.add(note);
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: rows.familyId, memberId: rows.ownerId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(notes.find(rows.familyId, kept.id)).toEqual(kept);
    expect(notes.find(rows.familyId, others.id)).toEqual(others);
    expect(countOf(opened, rows.familyId)).toBe(2);
  });

  it("delete every note of the family only, with no files to remove", async () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const notes = new SqliteNoteRepository(opened.db);
    for (const rows of [ours, theirs]) {
      notes.add(noteOf(rows, { ownerId: rows.ownerId, title: "Private", at: 1000 }));
      notes.add(
        withSharing(noteOf(rows, { ownerId: rows.otherId, title: "Shared", at: 1000 }), true),
      );
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(countOf(opened, ours.familyId)).toBe(0);
    expect(countOf(opened, theirs.familyId)).toBe(2);
  });
});
