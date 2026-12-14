import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase, temporaryFileStorage } from "../../../../test-support/test-app.ts";
import { archived, filedIn, pinned, unfiled } from "../../domain/filing.ts";
import { newFolder, type Folder } from "../../domain/folder.ts";
import { newNote, recoloured, withSharing, type Note } from "../../domain/note.ts";
import { notesModule } from "../../index.ts";
import type { NotesFilter } from "../../ports/note-repository.ts";
import { SqliteFilingRepository } from "./sqlite-filing-repository.ts";
import { SqliteFolderRepository } from "./sqlite-folder-repository.ts";
import { SqliteNoteRepository } from "./sqlite-note-repository.ts";

const everyNote: NotesFilter = { folder: "all", archived: false };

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

function countOf({ sqlite }: Database, familyId: string, table = "notes"): number {
  return (
    sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE family_id = ?`)
      .get(familyId)?.n ?? 0
  );
}

function folderOf(rows: FamilyRows, memberId: string, name: string): Folder {
  return newFolder({
    id: randomUUID(),
    familyId: rows.familyId,
    memberId,
    details: { name, colour: "blue" },
    at: new Date(1000),
  });
}

/** The repositories of notes, folders and filing on one database. */
function repositoriesOn(opened: Database) {
  return {
    notes: new SqliteNoteRepository(opened.db),
    folders: new SqliteFolderRepository(opened.db),
    filings: new SqliteFilingRepository(opened.db),
  };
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
  it.each([
    ["notes", ["notes_family_owner_idx", "notes_family_updated_idx"]],
    ["note_folders", ["note_folders_family_member_idx"]],
    ["note_filings", ["note_filings_family_member_note_idx", "note_filings_family_note_idx"]],
  ])("makes %s on an empty database, each index led by family_id", (table, expected) => {
    const { sqlite } = openDatabase();
    const indexes = sqlite
      .prepare<[], { name: string; origin: string }>(`PRAGMA index_list('${table}')`)
      .all()
      .filter((index) => index.origin === "c");
    expect(indexes.map((index) => index.name).toSorted()).toEqual(expected);
    for (const index of indexes) {
      const [first] = sqlite
        .prepare<[], { name: string }>(`PRAGMA index_info('${index.name}')`)
        .all();
      expect(first?.name, index.name).toBe("family_id");
    }
  });

  it("refuses a colour that isn't one of the member colours", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    new SqliteNoteRepository(opened.db).add(note);
    expect(() =>
      opened.sqlite.prepare("UPDATE notes SET colour = 'black' WHERE id = ?").run(note.id),
    ).toThrow(/CHECK constraint failed/);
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

    const listed = notes.listSeenBy(rows.familyId, rows.ownerId, everyNote);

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
      colour: null,
      preview: "short",
      filing: unfiled,
    });
    expect(listed[1]?.preview).toBe("x".repeat(280));
    expect(titlesOf(notes.listSeenBy(rows.familyId, rows.otherId, everyNote))).toEqual(["Theirs", "Shared"]);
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

    expect(notes.listSeenBy(ours.familyId, ours.ownerId, everyNote)).toEqual([]);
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
      colour: "teal",
    };
    notes.update(changed);
    expect(notes.find(rows.familyId, note.id)).toEqual(changed);

    notes.delete(rows.familyId, note.id);
    expect(notes.find(rows.familyId, note.id)).toBeUndefined();
  });
});

describe("filing in the repositories", () => {
  it("lists pinned notes first, latest pinned first, then last updated, filtered by folder and archive", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, folders, filings } = repositoriesOn(opened);
    const folder = folderOf(rows, rows.ownerId, "Home");
    folders.add(folder);
    const [older, newer, pinnedFirst, pinnedLater, gone] = [1000, 2000, 3000, 4000, 5000].map(
      (at, index) => noteOf(rows, { ownerId: rows.ownerId, title: `Note ${String(index)}`, at }),
    ) as [Note, Note, Note, Note, Note];
    for (const note of [older, newer, pinnedFirst, pinnedLater, gone]) notes.add(note);
    const file = (note: Note, change: (filing: typeof unfiled) => typeof unfiled) => {
      filings.save(rows.familyId, rows.ownerId, note.id, change(unfiled), new Date(9000));
    };
    file(pinnedFirst, (filing) => pinned(filing, new Date(10_000)));
    file(pinnedLater, (filing) => pinned(filedIn(filing, folder.id), new Date(20_000)));
    file(older, (filing) => filedIn(filing, folder.id));
    file(gone, (filing) => archived(filing, new Date(10_000)));
    const listed = (filter: NotesFilter) =>
      titlesOf(notes.listSeenBy(rows.familyId, rows.ownerId, filter));

    expect(listed(everyNote)).toEqual(["Note 3", "Note 2", "Note 1", "Note 0"]);
    expect(listed({ folder: { folderId: folder.id }, archived: false })).toEqual([
      "Note 3",
      "Note 0",
    ]);
    expect(listed({ folder: "none", archived: false })).toEqual(["Note 2", "Note 1"]);
    expect(listed({ folder: "all", archived: true })).toEqual(["Note 4"]);
    expect(notes.listSeenBy(rows.familyId, rows.ownerId, everyNote)[0]?.filing).toEqual({
      folderId: folder.id,
      pinnedAt: new Date(20_000),
      archivedAt: null,
    });
    expect(folders.listOf(rows.familyId, rows.ownerId)).toEqual([{ ...folder, noteCount: 2 }]);
  });

  it("keeps one member's filing out of another's list and folders", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, folders, filings } = repositoriesOn(opened);
    const shared = withSharing(noteOf(rows, { ownerId: rows.ownerId, title: "Shared", at: 1 }), true);
    notes.add(shared);
    const othersFolder = folderOf(rows, rows.otherId, "Theirs");
    folders.add(othersFolder);
    filings.save(
      rows.familyId,
      rows.otherId,
      shared.id,
      archived(filedIn(unfiled, othersFolder.id), new Date(5)),
      new Date(5),
    );

    expect(notes.listSeenBy(rows.familyId, rows.ownerId, everyNote)[0]?.filing).toEqual(unfiled);
    expect(notes.listSeenBy(rows.familyId, rows.otherId, everyNote)).toEqual([]);
    expect(folders.listOf(rows.familyId, rows.ownerId)).toEqual([]);
    expect(filings.find(rows.familyId, rows.ownerId, shared.id)).toEqual(unfiled);
  });

  it("hides another member's filing of a note made private, and brings it back when it is shared again", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, folders, filings } = repositoriesOn(opened);
    const shared = withSharing(noteOf(rows, { ownerId: rows.ownerId, title: "Shared", at: 1 }), true);
    notes.add(shared);
    const folder = folderOf(rows, rows.otherId, "Mine");
    folders.add(folder);
    const filing = pinned(filedIn(unfiled, folder.id), new Date(7));
    filings.save(rows.familyId, rows.otherId, shared.id, filing, new Date(7));

    notes.update(withSharing(shared, false));
    expect(notes.listSeenBy(rows.familyId, rows.otherId, everyNote)).toEqual([]);
    expect(folders.listOf(rows.familyId, rows.otherId)).toEqual([{ ...folder, noteCount: 0 }]);
    expect(countOf(opened, rows.familyId, "note_filings")).toBe(1);

    notes.update(shared);
    expect(notes.listSeenBy(rows.familyId, rows.otherId, everyNote)[0]?.filing).toEqual(filing);
    expect(folders.listOf(rows.familyId, rows.otherId)).toEqual([{ ...folder, noteCount: 1 }]);
  });

  it("moves a folder's notes to No folder, and deletes a note's filings", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, folders, filings } = repositoriesOn(opened);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1 });
    notes.add(note);
    const folder = folderOf(rows, rows.ownerId, "Home");
    folders.add(folder);
    const filing = pinned(filedIn(unfiled, folder.id), new Date(3));
    filings.save(rows.familyId, rows.ownerId, note.id, filing, new Date(3));

    filings.moveOutOfFolder(rows.familyId, rows.ownerId, folder.id, new Date(4));
    folders.delete(rows.familyId, folder.id);
    expect(filings.find(rows.familyId, rows.ownerId, note.id)).toEqual({ ...filing, folderId: null });
    expect(folders.find(rows.familyId, folder.id)).toBeUndefined();

    filings.deleteForNote(rows.familyId, note.id);
    notes.delete(rows.familyId, note.id);
    expect(countOf(opened, rows.familyId, "note_filings")).toBe(0);
  });

  it("saves a colour without changing the note's last updated", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    notes.add(note);

    notes.update(recoloured(note, "violet"));

    expect(notes.find(rows.familyId, note.id)).toEqual({ ...note, colour: "violet" });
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

  it("delete a removed member's folders and filing, and others' filing of their private notes", async () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, folders, filings } = repositoriesOn(opened);
    const theirShared = withSharing(
      noteOf(rows, { ownerId: rows.ownerId, title: "Shared", at: 1 }),
      true,
    );
    const theirPrivate = withSharing(
      noteOf(rows, { ownerId: rows.ownerId, title: "Was shared", at: 1 }),
      true,
    );
    const others = withSharing(noteOf(rows, { ownerId: rows.otherId, title: "Other's", at: 1 }), true);
    for (const note of [recoloured(theirShared, "red"), theirPrivate, others]) notes.add(note);
    const theirFolder = folderOf(rows, rows.ownerId, "Theirs");
    const keptFolder = folderOf(rows, rows.otherId, "Kept");
    folders.add(theirFolder);
    folders.add(keptFolder);
    const at = new Date(2);
    filings.save(rows.familyId, rows.ownerId, others.id, filedIn(unfiled, theirFolder.id), at);
    filings.save(rows.familyId, rows.ownerId, theirShared.id, pinned(unfiled, at), at);
    const keptFiling = filedIn(unfiled, keptFolder.id);
    filings.save(rows.familyId, rows.otherId, theirShared.id, keptFiling, at);
    filings.save(rows.familyId, rows.otherId, theirPrivate.id, pinned(unfiled, at), at);
    notes.update(withSharing(theirPrivate, false));
    const definition = await definitionOn(opened);

    opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: rows.familyId, memberId: rows.ownerId }),
    );

    expect(notes.find(rows.familyId, theirShared.id)?.colour).toBe("red");
    expect(notes.find(rows.familyId, theirPrivate.id)).toBeUndefined();
    expect(folders.find(rows.familyId, theirFolder.id)).toBeUndefined();
    expect(folders.find(rows.familyId, keptFolder.id)).toEqual(keptFolder);
    expect(filings.find(rows.familyId, rows.otherId, theirShared.id)).toEqual(keptFiling);
    expect(countOf(opened, rows.familyId, "note_filings")).toBe(1);
  });

  it("delete every note of the family only, with no files to remove", async () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const notes = new SqliteNoteRepository(opened.db);
    const { folders, filings } = repositoriesOn(opened);
    for (const rows of [ours, theirs]) {
      const note = noteOf(rows, { ownerId: rows.ownerId, title: "Private", at: 1000 });
      notes.add(note);
      notes.add(
        withSharing(noteOf(rows, { ownerId: rows.otherId, title: "Shared", at: 1000 }), true),
      );
      const folder = folderOf(rows, rows.ownerId, "Home");
      folders.add(folder);
      filings.save(rows.familyId, rows.ownerId, note.id, filedIn(unfiled, folder.id), new Date(1));
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    for (const table of ["notes", "note_folders", "note_filings"]) {
      expect(countOf(opened, ours.familyId, table), table).toBe(0);
    }
    expect(countOf(opened, theirs.familyId)).toBe(2);
    expect(countOf(opened, theirs.familyId, "note_folders")).toBe(1);
    expect(countOf(opened, theirs.familyId, "note_filings")).toBe(1);
  });
});
