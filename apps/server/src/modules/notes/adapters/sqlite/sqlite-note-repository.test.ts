import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type { ItemsMadeThrough, ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
} from "../../../../test-support/test-app.ts";
import { unusedDiskSpace } from "../../../../test-support/unused-disk-space.ts";
import { noMadeThrough, nothingMadeThrough } from "../../../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../../../test-support/unused-email.ts";
import { unusedAppPush } from "../../../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../../../test-support/unused-links.ts";
import { unusedMapsFolder } from "../../../../test-support/unused-maps-folder.ts";
import { unusedMedia } from "../../../../test-support/unused-media.ts";
import { newChecklistItem, tick, type ChecklistItem } from "../../domain/checklist-item.ts";
import { archived, filedIn, pinned, unfiled } from "../../domain/filing.ts";
import { newFolder, type Folder } from "../../domain/folder.ts";
import { newNote, recoloured, saved, withSharing, type Note } from "../../domain/note.ts";
import {
  firstKeptNumber,
  NOTE_VERSIONS_KEPT,
  type NoteVersion,
  type NoteVersionEntry,
} from "../../domain/note-version.ts";
import { notesModule } from "../../index.ts";
import type { NotesFilter } from "../../ports/note-repository.ts";
import { SqliteChecklistRepository } from "./sqlite-checklist-repository.ts";
import { SqliteFilingRepository } from "./sqlite-filing-repository.ts";
import { SqliteFolderRepository } from "./sqlite-folder-repository.ts";
import { SqliteNoteRepository } from "./sqlite-note-repository.ts";
import { SqliteNoteVersionRepository } from "./sqlite-note-version-repository.ts";
import { Transactions } from "../../../../platform/database/transactions.ts";
import { unusedWebhookPorts } from "../../../../test-support/unused-webhook-ports.ts";
import { UploadClaims } from "../../../../platform/storage/uploads/module-uploads.ts";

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

/** The repositories of notes, folders, filing, checklists and versions on one database. */
function repositoriesOn(opened: Database) {
  return {
    notes: new SqliteNoteRepository(opened.db, nothingMadeThrough),
    folders: new SqliteFolderRepository(opened.db),
    filings: new SqliteFilingRepository(opened.db),
    checklist: new SqliteChecklistRepository(opened.db, nothingMadeThrough),
    versions: new SqliteNoteVersionRepository(opened.db),
  };
}

/** A save of the note numbered `number`, by `savedBy`, holding one checklist item. */
function versionOf(note: Note, number: number, savedBy = note.ownerId): NoteVersion {
  return {
    id: randomUUID(),
    familyId: note.familyId,
    noteId: note.id,
    number,
    title: `Version ${number}`,
    text: `text ${number}`,
    checklistItems: [{ id: randomUUID(), text: "Milk", indent: 0, position: 0, ticked: true }],
    savedBy,
    firstSavedAt: new Date(number * 1000),
    savedAt: new Date(number * 1000),
    kind: "save",
    restoredFromNumber: null,
  };
}

/** The version as the history lists it, without its text and checklist. */
function entryOf(version: NoteVersion): NoteVersionEntry {
  const { text: _text, checklistItems: _checklistItems, ...entry } = version;
  return entry;
}

/** An item on the note's checklist at `position`, added by the note's owner. */
function itemOn(note: Note, text: string, position = 0): ChecklistItem {
  const item = newChecklistItem({
    id: randomUUID(),
    familyId: note.familyId,
    noteId: note.id,
    text,
    indent: 0,
    by: note.ownerId,
    at: new Date(1000),
  });
  return { ...item, position };
}

async function definitionOn(opened: Database): Promise<ModuleDefinition> {
  const storage = await temporaryFileStorage(opened);
  onTestFinished(() => storage.close());
  return notesModule({
    database: opened,
    transactions: new Transactions(opened.sqlite),
    clock: new FakeClock(),
    liveEvents: { publish: () => undefined },
    files: storage.files,
    uploads: new UploadClaims(new FakeClock()),
    media: unusedMedia,
    email: unusedEmail,
    notifications: {
      notify: async () => undefined,
      withdraw: () => undefined,
      markRead: () => undefined,
    },
    reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
    connections: { thatMayKnowWhoIsHome: () => [] },
    ...unusedWebhookPorts,
    timeZones: { family: () => "UTC", ofMember: () => "UTC" },
    audit: { record: () => undefined },
    instanceOrigin: "http://localhost:3000",
    mapsFolder: unusedMapsFolder,
    diskSpace: unusedDiskSpace,
    outgoingFetch: unusedOutgoingFetch,
    seals: unusedSeals,
    madeThrough: noMadeThrough,
    release: "0.0.0-test",
    logger: silentLogger,
    modules: { isOn: () => true },
    links: unusedLinks,
    familyPosts: unusedFamilyPosts,
    appPush: unusedAppPush,
    appSessions: unusedAppSessions,
    members: {
      find: () => undefined,
      list: () => [],
      parents: () => [],
      permissionFor: () => "none",
    },
  });
}

describe("the notes' migration", () => {
  it.each([
    ["notes", ["notes_family_owner_idx", "notes_family_updated_idx"]],
    ["note_folders", ["note_folders_family_member_idx"]],
    ["note_filings", ["note_filings_family_member_note_idx", "note_filings_family_note_idx"]],
    ["note_checklist_items", ["note_checklist_items_family_note_idx"]],
    ["note_versions", ["note_versions_family_note_idx"]],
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
    new SqliteNoteRepository(opened.db, nothingMadeThrough).add(note);
    expect(() =>
      opened.sqlite.prepare("UPDATE notes SET colour = 'black' WHERE id = ?").run(note.id),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses a checklist item ticked by someone with no time, or the other way round, or indented too far", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, checklist } = repositoriesOn(opened);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    notes.add(note);
    const item = itemOn(note, "Milk");
    checklist.add(item);
    for (const refused of [
      "UPDATE note_checklist_items SET ticked_by = added_by WHERE id = ?",
      "UPDATE note_checklist_items SET ticked_at = 5 WHERE id = ?",
      "UPDATE note_checklist_items SET indent = 2 WHERE id = ?",
      "UPDATE note_checklist_items SET indent = -1 WHERE id = ?",
    ]) {
      expect(() => opened.sqlite.prepare(refused).run(item.id), refused).toThrow(
        /CHECK constraint failed/,
      );
    }
    checklist.update(tick(item, rows.otherId, new Date(2000)).item);
    expect(checklist.find(rows.familyId, item.id)?.ticked).toEqual({
      by: rows.otherId,
      at: new Date(2000),
    });
  });
});

describe("the note repository", () => {
  it("lists the member's own notes and the shared ones, last updated first, with a preview", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db, nothingMadeThrough);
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
      version: 1,
      preview: "short",
      filing: unfiled,
      checklistCount: 0,
      checklistTickedCount: 0,
    });
    expect(listed[1]?.preview).toBe("x".repeat(280));
    expect(titlesOf(notes.listSeenBy(rows.familyId, rows.otherId, everyNote))).toEqual([
      "Theirs",
      "Shared",
    ]);
  });

  it("never reads or changes another family's notes", () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const notes = new SqliteNoteRepository(opened.db, nothingMadeThrough);
    const theirNote = withSharing(
      noteOf(theirs, { ownerId: theirs.ownerId, title: "Theirs", at: 1000 }),
      true,
    );
    notes.add(theirNote);

    expect(notes.listSeenBy(ours.familyId, ours.ownerId, everyNote)).toEqual([]);
    expect(notes.find(ours.familyId, theirNote.id)).toBeUndefined();
    notes.update({ ...theirNote, familyId: ours.familyId, shared: false });
    expect(notes.saveContent({ ...theirNote, familyId: ours.familyId, title: "Changed" }, 1)).toBe(
      false,
    );
    notes.delete(ours.familyId, theirNote.id);
    expect(notes.find(theirs.familyId, theirNote.id)).toEqual(theirNote);
  });

  it("finds any note of the family by id, private or shared, and saves and deletes it", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db, nothingMadeThrough);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 }, "text");
    notes.add(note);
    expect(notes.find(rows.familyId, note.id)).toEqual(note);

    const changed: Note = { ...note, shared: true, colour: "teal" };
    notes.update(changed);
    expect(notes.find(rows.familyId, note.id)).toEqual(changed);

    notes.delete(rows.familyId, note.id);
    expect(notes.find(rows.familyId, note.id)).toBeUndefined();
  });
});

describe("what notes were made through", () => {
  it("records notes added, changed by themselves or their checklist, and removed", () => {
    const opened = openDatabase();
    const writes: string[] = [];
    const record: ItemsMadeThrough = {
      ...nothingMadeThrough,
      added: (id) => writes.push(`added ${id}`),
      changed: (id) => writes.push(`changed ${id}`),
      removed: (ids) => writes.push(`removed ${ids.join()}`),
    };
    const notes = new SqliteNoteRepository(opened.db, record);
    const checklist = new SqliteChecklistRepository(opened.db, record);
    const rows = familyWithMembers(opened, "made");
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Shopping", at: 1000 });
    const item = newChecklistItem({
      id: randomUUID(),
      familyId: rows.familyId,
      noteId: note.id,
      text: "Milk",
      indent: 0,
      by: rows.ownerId,
      at: new Date(1000),
    });

    notes.add(note);
    checklist.replaceChecklistItems(rows.familyId, note.id, [item]);
    expect(writes.splice(0)).toEqual([`added ${note.id}`]);

    notes.update(recoloured(note, "blue"));
    notes.saveContent({ ...note, version: 2 }, 7);
    checklist.update(item);
    checklist.delete(rows.familyId, item.id);
    checklist.delete(rows.familyId, item.id);
    notes.delete(rows.familyId, note.id);
    expect(writes).toEqual([
      `changed ${note.id}`,
      `changed ${note.id}`,
      `changed ${note.id}`,
      `removed ${note.id}`,
    ]);
  });
});

describe("saving a note's content", () => {
  it("saves only while the stored note is at the version the save started from", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db, nothingMadeThrough);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 }, "text");
    notes.add(note);
    const first = saved(note, { title: "First", text: "" }, 1, rows.otherId, new Date(2000));

    expect(notes.saveContent(first, 1)).toBe(true);
    expect(notes.find(rows.familyId, note.id)).toEqual(first);

    // A second save from version 1 changes no row: the note is at version 2 now.
    const stale = saved(note, { title: "Stale", text: "" }, 1, rows.ownerId, new Date(3000));
    expect(notes.saveContent(stale, 1)).toBe(false);
    expect(notes.find(rows.familyId, note.id)).toEqual(first);
  });

  it("never touches the version or last saved when sharing or recolouring", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db, nothingMadeThrough);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    notes.add(note);

    notes.update({ ...note, shared: true, title: "Ignored", version: 9, updatedAt: new Date(5) });

    expect(notes.find(rows.familyId, note.id)).toEqual({ ...note, shared: true });
  });
});

describe("the checklist repository", () => {
  it("lists a note's items in their order, renumbers them and saves each change", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, checklist } = repositoriesOn(opened);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    const other = noteOf(rows, { ownerId: rows.ownerId, title: "Other", at: 1000 });
    notes.add(note);
    notes.add(other);
    const milk = itemOn(note, "Milk", 0);
    const eggs = itemOn(note, "Eggs", 1);
    const bread = itemOn(note, "Bread", 2);
    for (const item of [bread, milk, eggs, itemOn(other, "Elsewhere")]) checklist.add(item);
    expect(checklist.listOf(rows.familyId, note.id)).toEqual([milk, eggs, bread]);

    checklist.renumber([
      { ...bread, position: 0 },
      { ...milk, position: 1 },
      { ...eggs, position: 2 },
    ]);
    const changed = {
      ...eggs,
      text: "Free-range eggs",
      indent: 1,
      position: 2,
      updatedAt: new Date(5000),
    };
    checklist.update(changed);
    expect(checklist.listOf(rows.familyId, note.id).map((item) => item.text)).toEqual([
      "Bread",
      "Milk",
      "Free-range eggs",
    ]);
    expect(checklist.find(rows.familyId, eggs.id)).toEqual(changed);

    checklist.delete(rows.familyId, milk.id);
    expect(checklist.find(rows.familyId, milk.id)).toBeUndefined();
    checklist.deleteForNote(rows.familyId, note.id);
    expect(checklist.listOf(rows.familyId, note.id)).toEqual([]);
    expect(checklist.listOf(rows.familyId, other.id)).toHaveLength(1);
  });

  it("replaces a note's items whole", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, checklist } = repositoriesOn(opened);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    notes.add(note);
    checklist.add(itemOn(note, "Old", 0));
    checklist.add(itemOn(note, "Older", 1));
    const restored = [itemOn(note, "Restored", 0), itemOn(note, "Again", 1)].map(
      (item) => tick(item, rows.otherId, new Date(3000)).item,
    );

    checklist.replaceChecklistItems(rows.familyId, note.id, restored);
    expect(checklist.listOf(rows.familyId, note.id)).toEqual(restored);
    checklist.replaceChecklistItems(rows.familyId, note.id, []);
    expect(checklist.listOf(rows.familyId, note.id)).toEqual([]);
  });

  it("never reads or changes another family's items", () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const { notes, checklist } = repositoriesOn(opened);
    const theirNote = noteOf(theirs, { ownerId: theirs.ownerId, title: "Theirs", at: 1000 });
    notes.add(theirNote);
    const item = itemOn(theirNote, "Theirs");
    checklist.add(item);

    expect(checklist.find(ours.familyId, item.id)).toBeUndefined();
    expect(checklist.listOf(ours.familyId, theirNote.id)).toEqual([]);
    checklist.update({ ...item, familyId: ours.familyId, text: "Changed" });
    checklist.renumber([{ ...item, familyId: ours.familyId, position: 7 }]);
    checklist.delete(ours.familyId, item.id);
    checklist.deleteForNote(ours.familyId, theirNote.id);
    expect(checklist.find(theirs.familyId, item.id)).toEqual(item);
  });

  it("counts each listed note's items and ticked items", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, checklist } = repositoriesOn(opened);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    notes.add(note);
    checklist.add(tick(itemOn(note, "One", 0), rows.ownerId, new Date(2000)).item);
    checklist.add(itemOn(note, "Two", 1));
    checklist.add(itemOn(note, "Three", 2));

    expect(notes.listSeenBy(rows.familyId, rows.ownerId, everyNote)[0]).toMatchObject({
      checklistCount: 3,
      checklistTickedCount: 1,
    });
  });
});

describe("filing in the repositories", () => {
  it("lists pinned notes first, latest pinned first, then last updated, filtered by folder and archive", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, folders, filings } = repositoriesOn(opened);
    const folder = folderOf(rows, rows.ownerId, "Home");
    folders.add(folder);
    const noteAt = (index: number): Note =>
      noteOf(rows, {
        ownerId: rows.ownerId,
        title: `Note ${String(index)}`,
        at: (index + 1) * 1000,
      });
    const older = noteAt(0);
    const newer = noteAt(1);
    const pinnedFirst = noteAt(2);
    const pinnedLater = noteAt(3);
    const gone = noteAt(4);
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
    const shared = withSharing(
      noteOf(rows, { ownerId: rows.ownerId, title: "Shared", at: 1 }),
      true,
    );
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
    const shared = withSharing(
      noteOf(rows, { ownerId: rows.ownerId, title: "Shared", at: 1 }),
      true,
    );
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
    expect(filings.find(rows.familyId, rows.ownerId, note.id)).toEqual({
      ...filing,
      folderId: null,
    });
    expect(folders.find(rows.familyId, folder.id)).toBeUndefined();

    filings.deleteForNote(rows.familyId, note.id);
    notes.delete(rows.familyId, note.id);
    expect(countOf(opened, rows.familyId, "note_filings")).toBe(0);
  });

  it("saves a colour without changing the note's last updated", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db, nothingMadeThrough);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    notes.add(note);

    notes.update(recoloured(note, "violet"));

    expect(notes.find(rows.familyId, note.id)).toEqual({ ...note, colour: "violet" });
  });
});

describe("the note version repository", () => {
  it("lists a note's versions newest first without their content, and finds, updates and deletes them", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, versions } = repositoriesOn(opened);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    const other = noteOf(rows, { ownerId: rows.ownerId, title: "Other", at: 1000 });
    notes.add(note);
    notes.add(other);
    const first = versionOf(note, 1);
    const second = versionOf(note, 2, rows.otherId);
    const restore: NoteVersion = {
      ...versionOf(note, 3),
      kind: "restore",
      restoredFromNumber: 1,
    };
    const othersVersion = versionOf(other, 1);
    for (const version of [first, second, restore, othersVersion]) versions.add(version);

    expect(versions.listOf(rows.familyId, note.id)).toStrictEqual(
      [restore, second, first].map(entryOf),
    );
    expect(versions.latestOf(rows.familyId, note.id)).toEqual(restore);
    expect(versions.find(rows.familyId, note.id, second.id)).toEqual(second);
    expect(versions.find(rows.familyId, note.id, othersVersion.id)).toBeUndefined();

    const folded: NoteVersion = {
      ...restore,
      title: "Folded",
      text: "folded",
      checklistItems: [],
      savedAt: new Date(9000),
    };
    versions.update(folded);
    expect(versions.find(rows.familyId, note.id, restore.id)).toEqual(folded);

    versions.deleteForNote(rows.familyId, note.id);
    expect(versions.listOf(rows.familyId, note.id)).toEqual([]);
    expect(versions.listOf(rows.familyId, other.id)).toEqual([entryOf(othersVersion)]);
  });

  it("drops a note's versions below the first kept number, keeping the newest 20", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, versions } = repositoriesOn(opened);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    const other = noteOf(rows, { ownerId: rows.ownerId, title: "Other", at: 1000 });
    notes.add(note);
    notes.add(other);
    for (let number = 1; number <= 25; number += 1) versions.add(versionOf(note, number));
    versions.add(versionOf(other, 1));

    versions.dropOlderThan(rows.familyId, note.id, firstKeptNumber(25));

    const kept = versions.listOf(rows.familyId, note.id).map((version) => version.number);
    expect(kept).toHaveLength(NOTE_VERSIONS_KEPT);
    expect(kept[0]).toBe(25);
    expect(kept.at(-1)).toBe(6);
    expect(versions.listOf(rows.familyId, other.id)).toHaveLength(1);
  });

  it("never reads or changes another family's versions", () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const { notes, versions } = repositoriesOn(opened);
    const theirNote = noteOf(theirs, { ownerId: theirs.ownerId, title: "Theirs", at: 1000 });
    notes.add(theirNote);
    const version = versionOf(theirNote, 1);
    versions.add(version);

    expect(versions.listOf(ours.familyId, theirNote.id)).toEqual([]);
    expect(versions.latestOf(ours.familyId, theirNote.id)).toBeUndefined();
    expect(versions.find(ours.familyId, theirNote.id, version.id)).toBeUndefined();
    versions.update({ ...version, familyId: ours.familyId, title: "Changed" });
    versions.dropOlderThan(ours.familyId, theirNote.id, 5);
    versions.deleteForNote(ours.familyId, theirNote.id);
    expect(versions.find(theirs.familyId, theirNote.id, version.id)).toEqual(version);
  });

  it("refuses a restore with no number restored from, or a save with one", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, versions } = repositoriesOn(opened);
    const note = noteOf(rows, { ownerId: rows.ownerId, title: "Own", at: 1000 });
    notes.add(note);
    expect(() => versions.add({ ...versionOf(note, 1), kind: "restore" })).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => versions.add({ ...versionOf(note, 1), restoredFromNumber: 1 })).toThrow(
      /CHECK constraint failed/,
    );
  });
});

describe("the module's data handlers", () => {
  it("delete a removed member's private notes only, keeping their shared ones", async () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const notes = new SqliteNoteRepository(opened.db, nothingMadeThrough);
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
    const others = withSharing(
      noteOf(rows, { ownerId: rows.otherId, title: "Other's", at: 1 }),
      true,
    );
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

  it("delete the checklists of a removed member's private notes first, keeping every item on shared notes", async () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, checklist } = repositoriesOn(opened);
    const theirPrivate = noteOf(rows, { ownerId: rows.ownerId, title: "Private", at: 1 });
    const othersShared = withSharing(
      noteOf(rows, { ownerId: rows.otherId, title: "Other's", at: 1 }),
      true,
    );
    notes.add(theirPrivate);
    notes.add(othersShared);
    checklist.add(itemOn(theirPrivate, "Secret"));
    // Items the removed member added and ticked on another member's shared note.
    const addedByThem = { ...othersShared, ownerId: rows.ownerId };
    const kept = [
      itemOn(addedByThem, "Theirs", 0),
      tick(itemOn(addedByThem, "Ticked", 1), rows.ownerId, new Date(2)).item,
    ];
    for (const item of kept) checklist.add(item);
    const definition = await definitionOn(opened);

    opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: rows.familyId, memberId: rows.ownerId }),
    );

    expect(notes.find(rows.familyId, theirPrivate.id)).toBeUndefined();
    expect(checklist.listOf(rows.familyId, theirPrivate.id)).toEqual([]);
    expect(checklist.listOf(rows.familyId, othersShared.id)).toEqual(kept);
  });

  it("delete the versions of a removed member's private notes first, keeping every version of shared notes", async () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const { notes, versions } = repositoriesOn(opened);
    const theirPrivate = noteOf(rows, { ownerId: rows.ownerId, title: "Private", at: 1 });
    const theirShared = withSharing(
      noteOf(rows, { ownerId: rows.ownerId, title: "Shared", at: 1 }),
      true,
    );
    const othersShared = withSharing(
      noteOf(rows, { ownerId: rows.otherId, title: "Other's", at: 1 }),
      true,
    );
    for (const note of [theirPrivate, theirShared, othersShared]) notes.add(note);
    versions.add(versionOf(theirPrivate, 1));
    const kept = [versionOf(theirShared, 1), versionOf(othersShared, 1, rows.ownerId)];
    for (const version of kept) versions.add(version);
    const definition = await definitionOn(opened);

    opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: rows.familyId, memberId: rows.ownerId }),
    );

    expect(notes.find(rows.familyId, theirPrivate.id)).toBeUndefined();
    expect(versions.listOf(rows.familyId, theirPrivate.id)).toEqual([]);
    for (const version of kept) {
      expect(versions.find(rows.familyId, version.noteId, version.id)).toEqual(version);
    }
  });

  it("delete every note of the family only, with no files to remove", async () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const notes = new SqliteNoteRepository(opened.db, nothingMadeThrough);
    const { folders, filings, checklist, versions } = repositoriesOn(opened);
    for (const rows of [ours, theirs]) {
      const note = noteOf(rows, { ownerId: rows.ownerId, title: "Private", at: 1000 });
      notes.add(note);
      notes.add(
        withSharing(noteOf(rows, { ownerId: rows.otherId, title: "Shared", at: 1000 }), true),
      );
      const folder = folderOf(rows, rows.ownerId, "Home");
      folders.add(folder);
      filings.save(rows.familyId, rows.ownerId, note.id, filedIn(unfiled, folder.id), new Date(1));
      checklist.add(itemOn(note, "Milk"));
      versions.add(versionOf(note, 1));
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    for (const table of [
      "notes",
      "note_folders",
      "note_filings",
      "note_checklist_items",
      "note_versions",
    ]) {
      expect(countOf(opened, ours.familyId, table), table).toBe(0);
    }
    expect(countOf(opened, theirs.familyId)).toBe(2);
    expect(countOf(opened, theirs.familyId, "note_folders")).toBe(1);
    expect(countOf(opened, theirs.familyId, "note_filings")).toBe(1);
    expect(countOf(opened, theirs.familyId, "note_checklist_items")).toBe(1);
    expect(countOf(opened, theirs.familyId, "note_versions")).toBe(1);
  });
});
