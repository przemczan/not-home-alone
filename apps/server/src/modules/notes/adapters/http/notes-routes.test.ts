import { randomUUID } from "node:crypto";
import {
  checklistItemAddedEvent,
  checklistItemChangedEvent,
  checklistItemDeletedEvent,
  checklistItemMovedEvent,
  checklistItemTickedEvent,
  checklistItemUntickedEvent,
  CHECKLIST_MAX_ITEMS,
  folderDeletedEvent,
  folderSavedEvent,
  noteCreatedEvent,
  noteDeletedEvent,
  noteFiledEvent,
  noteHiddenEvent,
  noteRecolouredEvent,
  noteSavedEvent,
  noteShownEvent,
  NOTES_MODULE_KEY,
  problemMediaType,
  problemTypes,
  type ChecklistItem,
  type Note,
  type NoteFolder,
  type NoteSummary,
  type NoteVersionDetails,
  type NoteVersionEntry,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { notesModule } from "../../index.ts";

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface NotesFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/**
 * A family whose notes module records what it publishes: the module is built with the platform's
 * port wrapped in a spy that keeps each event and passes it on.
 */
async function notesFamily(): Promise<NotesFamily> {
  const published: Published[] = [];
  const recording: ModuleFactory = (platform) =>
    notesModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
    });
  const others = instanceModules.filter((module) => module !== notesModule);
  const family = await makeFamily({ modules: [...others, recording] });
  families.push(family);
  return { ...family, published };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

interface Call {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly url: string;
  readonly payload?: object;
}

const calls = {
  listNotes: (query = ""): Call => ({ method: "GET", url: `/api/v1/notes/notes${query}` }),
  createNote: (title: string, text = ""): Call => ({
    method: "POST",
    url: "/api/v1/notes/notes",
    payload: { title, text },
  }),
  createNoteWithChecklist: (
    title: string,
    checklist: readonly { readonly text: string; readonly indent?: number }[],
  ): Call => ({
    method: "POST",
    url: "/api/v1/notes/notes",
    payload: { title, text: "", checklist },
  }),
  getNote: (noteId: string): Call => ({ method: "GET", url: `/api/v1/notes/notes/${noteId}` }),
  saveNote: (noteId: string, title: string, text = "", baseVersion = 1): Call => ({
    method: "PUT",
    url: `/api/v1/notes/notes/${noteId}/content`,
    payload: { title, text, baseVersion },
  }),
  shareNote: (noteId: string): Call => ({
    method: "PUT",
    url: `/api/v1/notes/notes/${noteId}/shared`,
  }),
  makeNotePrivate: (noteId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/notes/notes/${noteId}/shared`,
  }),
  deleteNote: (noteId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/notes/notes/${noteId}`,
  }),
  recolourNote: (noteId: string, colour: string | null): Call => ({
    method: "PUT",
    url: `/api/v1/notes/notes/${noteId}/colour`,
    payload: { colour },
  }),
  fileNote: (noteId: string, folderId: string | null): Call => ({
    method: "PUT",
    url: `/api/v1/notes/notes/${noteId}/folder`,
    payload: { folderId },
  }),
  pinNote: (noteId: string): Call => ({ method: "PUT", url: `/api/v1/notes/notes/${noteId}/pin` }),
  unpinNote: (noteId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/notes/notes/${noteId}/pin`,
  }),
  archiveNote: (noteId: string): Call => ({
    method: "PUT",
    url: `/api/v1/notes/notes/${noteId}/archived`,
  }),
  unarchiveNote: (noteId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/notes/notes/${noteId}/archived`,
  }),
  listNoteFolders: (): Call => ({ method: "GET", url: "/api/v1/notes/folders" }),
  makeNoteFolder: (name: string, colour = "blue"): Call => ({
    method: "POST",
    url: "/api/v1/notes/folders",
    payload: { name, colour },
  }),
  changeNoteFolder: (folderId: string, name: string, colour = "blue"): Call => ({
    method: "PUT",
    url: `/api/v1/notes/folders/${folderId}`,
    payload: { name, colour },
  }),
  deleteNoteFolder: (folderId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/notes/folders/${folderId}`,
  }),
  listChecklistItems: (noteId: string): Call => ({
    method: "GET",
    url: `/api/v1/notes/notes/${noteId}/checklist-items`,
  }),
  addChecklistItem: (
    noteId: string,
    text: string,
    options: { readonly indent?: number; readonly afterItemId?: string | null } = {},
  ): Call => ({
    method: "POST",
    url: `/api/v1/notes/notes/${noteId}/checklist-items`,
    payload: { text, ...options },
  }),
  changeChecklistItem: (
    itemId: string,
    change: { readonly text?: string; readonly indent?: number },
  ): Call => ({
    method: "PATCH",
    url: `/api/v1/notes/checklist-items/${itemId}`,
    payload: change,
  }),
  tickChecklistItem: (itemId: string): Call => ({
    method: "PUT",
    url: `/api/v1/notes/checklist-items/${itemId}/ticked`,
  }),
  untickChecklistItem: (itemId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/notes/checklist-items/${itemId}/ticked`,
  }),
  moveChecklistItem: (itemId: string, afterItemId: string | null): Call => ({
    method: "PUT",
    url: `/api/v1/notes/checklist-items/${itemId}/position`,
    payload: { afterItemId },
  }),
  deleteChecklistItem: (itemId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/notes/checklist-items/${itemId}`,
  }),
  listNoteVersions: (noteId: string): Call => ({
    method: "GET",
    url: `/api/v1/notes/notes/${noteId}/versions`,
  }),
  getNoteVersion: (noteId: string, versionId: string): Call => ({
    method: "GET",
    url: `/api/v1/notes/notes/${noteId}/versions/${versionId}`,
  }),
  restoreNoteVersion: (noteId: string, versionId: string): Call => ({
    method: "POST",
    url: `/api/v1/notes/notes/${noteId}/versions/${versionId}/restore`,
  }),
};

/** The routes on notes, each on the given note; `writes` marks those that need edit. */
function everyRoute(
  noteId: string,
): { readonly name: string; readonly call: Call; readonly writes: boolean }[] {
  return [
    { name: "listNotes", call: calls.listNotes(), writes: false },
    { name: "getNote", call: calls.getNote(noteId), writes: false },
    { name: "createNote", call: calls.createNote("New"), writes: true },
    { name: "saveNote", call: calls.saveNote(noteId, "Saved"), writes: true },
    { name: "shareNote", call: calls.shareNote(noteId), writes: true },
    { name: "makeNotePrivate", call: calls.makeNotePrivate(noteId), writes: true },
    { name: "deleteNote", call: calls.deleteNote(noteId), writes: true },
    { name: "recolourNote", call: calls.recolourNote(noteId, "teal"), writes: true },
    // Filing needs view only (docs/notes/decisions/0005-edit-and-delete.md).
    { name: "fileNote", call: calls.fileNote(noteId, null), writes: false },
    { name: "pinNote", call: calls.pinNote(noteId), writes: false },
    { name: "unpinNote", call: calls.unpinNote(noteId), writes: false },
    { name: "archiveNote", call: calls.archiveNote(noteId), writes: false },
    { name: "unarchiveNote", call: calls.unarchiveNote(noteId), writes: false },
    { name: "listChecklistItems", call: calls.listChecklistItems(noteId), writes: false },
    { name: "addChecklistItem", call: calls.addChecklistItem(noteId, "Milk"), writes: true },
    { name: "listNoteVersions", call: calls.listNoteVersions(noteId), writes: false },
    {
      name: "restoreNoteVersion",
      call: calls.restoreNoteVersion(noteId, randomUUID()),
      writes: true,
    },
  ];
}

/** The routes on a checklist item, each on the given item; every one needs edit. */
function itemRoutes(itemId: string): { readonly name: string; readonly call: Call }[] {
  return [
    { name: "changeChecklistItem", call: calls.changeChecklistItem(itemId, { text: "Eggs" }) },
    { name: "tickChecklistItem", call: calls.tickChecklistItem(itemId) },
    { name: "untickChecklistItem", call: calls.untickChecklistItem(itemId) },
    { name: "moveChecklistItem", call: calls.moveChecklistItem(itemId, null) },
    { name: "deleteChecklistItem", call: calls.deleteChecklistItem(itemId) },
  ];
}

/** The folder routes, on the given folder. */
function folderRoutes(folderId: string): { readonly name: string; readonly call: Call }[] {
  return [
    { name: "listNoteFolders", call: calls.listNoteFolders() },
    { name: "makeNoteFolder", call: calls.makeNoteFolder("New") },
    { name: "changeNoteFolder", call: calls.changeNoteFolder(folderId, "Renamed") },
    { name: "deleteNoteFolder", call: calls.deleteNoteFolder(folderId) },
  ];
}

/** The routes that name a note: every one but listing and making a note. */
function noteRoutes(noteId: string): { readonly name: string; readonly call: Call }[] {
  return everyRoute(noteId).filter(
    (route) => route.name !== "listNotes" && route.name !== "createNote",
  );
}

async function call(
  family: Family,
  member: SignedInTestMember,
  request: Call,
): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method,
    url: request.url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
  });
}

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

async function expectStatus(response: Promise<InjectResponse>, status: number): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
}

async function makeNote(
  family: Family,
  member: SignedInTestMember,
  title: string,
  options: { readonly text?: string; readonly shared?: boolean } = {},
): Promise<Note> {
  const note = await answered<Note>(
    call(family, member, calls.createNote(title, options.text)),
    201,
  );
  if (options.shared !== true) return note;
  return answered<Note>(call(family, member, calls.shareNote(note.id)));
}

async function listedTitles(family: Family, member: SignedInTestMember): Promise<string[]> {
  const listed = await answered<{ notes: NoteSummary[] }>(call(family, member, calls.listNotes()));
  return listed.notes.map((note) => note.title);
}

async function switchModule(family: Family, admin: SignedInTestMember, on: boolean): Promise<void> {
  await expectStatus(
    family.app.inject({
      method: "PUT",
      url: `/api/v1/modules/${NOTES_MODULE_KEY}/switch`,
      headers: { ...apiHeaders, cookie: admin.cookie },
      payload: { on },
    }),
    200,
  );
}

describe("the notes routes", () => {
  it("makes a private note, then reads, saves, shares, makes private and deletes it", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const madeAt = family.clock.now().toISOString();

    const note = await makeNote(family, owner, "  Groceries ", { text: "- milk" });
    expect(note).toEqual({
      id: expect.any(String),
      ownerId: owner.member.id,
      title: "Groceries",
      text: "- milk",
      shared: false,
      createdAt: madeAt,
      updatedAt: madeAt,
      updatedBy: owner.member.id,
      colour: null,
      folderId: null,
      pinned: false,
      archived: false,
      version: 1,
    });
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(note);

    family.clock.advance({ minutes: 1 });
    const savedAt = family.clock.now().toISOString();
    const saved = await answered<Note>(call(family, owner, calls.saveNote(note.id, "", "- eggs")));
    expect(saved).toEqual({ ...note, title: "", text: "- eggs", updatedAt: savedAt, version: 2 });

    // Sharing isn't a save: who saved last, and when, stay.
    family.clock.advance({ minutes: 1 });
    const shared = await answered<Note>(call(family, owner, calls.shareNote(note.id)));
    expect(shared).toEqual({ ...saved, shared: true });

    // Once shared, another member with edit reads and saves it.
    expect(await answered(call(family, parent, calls.getNote(note.id)))).toEqual(shared);
    family.clock.advance({ minutes: 1 });
    const savedByParent = await answered<Note>(
      call(family, parent, calls.saveNote(note.id, "Shop", "- eggs", 2)),
    );
    expect(savedByParent).toEqual({
      ...shared,
      title: "Shop",
      updatedAt: family.clock.now().toISOString(),
      updatedBy: parent.member.id,
      version: 3,
    });

    family.clock.advance({ minutes: 1 });
    const madePrivate = await answered<Note>(call(family, owner, calls.makeNotePrivate(note.id)));
    expect(madePrivate).toEqual({ ...savedByParent, shared: false });
    expectProblem(await call(family, parent, calls.getNote(note.id)), 404, problemTypes.notFound);

    const deleted = await call(family, owner, calls.deleteNote(note.id));
    expect(deleted.statusCode, deleted.body).toBe(204);
    expect(deleted.body).toBe("");
    expectProblem(await call(family, owner, calls.getNote(note.id)), 404, problemTypes.notFound);
    expect(await listedTitles(family, owner)).toEqual([]);
  });

  it("leaves a note as it is when sharing a shared note or making a private note private", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "Mine");
    family.clock.advance({ minutes: 1 });

    expect(await answered(call(family, owner, calls.makeNotePrivate(note.id)))).toEqual(note);
    const shared = await answered<Note>(call(family, owner, calls.shareNote(note.id)));
    family.clock.advance({ minutes: 1 });
    expect(await answered(call(family, owner, calls.shareNote(note.id)))).toEqual(shared);
  });

  it("lists the caller's own notes and the others' shared ones, last updated first", async () => {
    const family = await notesFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const make = async (
      member: SignedInTestMember,
      title: string,
      options: { readonly text?: string; readonly shared?: boolean } = {},
    ): Promise<Note> => {
      family.clock.advance({ minutes: 1 });
      return makeNote(family, member, title, options);
    };

    const old = await make(parent, "Parent's old", { text: "x".repeat(300) });
    await make(parent, "Parent's shared", { shared: true });
    await make(child, "Child's private");
    await make(child, "Child's shared", { shared: true });
    await make(parent, "Parent's private");
    family.clock.advance({ minutes: 1 });
    await answered(call(family, parent, calls.saveNote(old.id, "Parent's old", "x".repeat(300))));

    expect(await listedTitles(family, parent)).toEqual([
      "Parent's old",
      "Parent's private",
      "Child's shared",
      "Parent's shared",
    ]);
    expect(await listedTitles(family, child)).toEqual([
      "Child's shared",
      "Child's private",
      "Parent's shared",
    ]);
    const listed = await answered<{ notes: NoteSummary[] }>(
      call(family, parent, calls.listNotes()),
    );
    const { text, ...fields } = await answered<Note>(call(family, parent, calls.getNote(old.id)));
    expect(listed.notes[0]).toEqual({
      ...fields,
      preview: text.slice(0, 280),
      checklistCount: 0,
      checklistTickedCount: 0,
    });
  });

  it("refuses a note with neither a title nor text, or too long", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "Mine");
    for (const refused of [
      calls.createNote("  ", " \n "),
      calls.createNote("x".repeat(201)),
      calls.createNote("", "x".repeat(100_001)),
      calls.saveNote(note.id, " ", ""),
      calls.saveNote(note.id, "x".repeat(201)),
    ]) {
      expectProblem(await call(family, owner, refused), 400, problemTypes.validationFailed);
    }
    // A title of 200 characters once trimmed is kept.
    const long = await makeNote(family, owner, ` ${"x".repeat(200)} `);
    expect(long.title).toHaveLength(200);
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(note);
  });

  it("answers an unknown note not-found", async () => {
    const family = await notesFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    for (const route of noteRoutes(randomUUID())) {
      expectProblem(await call(family, parent, route.call), 404, problemTypes.notFound);
    }
  });
});

describe("who sees and changes a note", () => {
  it("answers another member's private note not-found on every route, for a Parent and an admin too", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const owner = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "Diary", { text: "secret" });

    for (const member of [admin, parent, child]) {
      for (const route of noteRoutes(note.id)) {
        expectProblem(await call(family, member, route.call), 404, problemTypes.notFound);
      }
      expect(await listedTitles(family, member)).toEqual([]);
    }
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(note);
  });

  it("lets only the owner share a note or make it private, refusing anyone else forbidden", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const owner = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "Family memo", { shared: true });

    for (const member of [admin, parent, child]) {
      for (const refused of [calls.shareNote(note.id), calls.makeNotePrivate(note.id)]) {
        expectProblem(await call(family, member, refused), 403, problemTypes.forbidden);
      }
    }
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(note);
  });

  it("lets a Parent or an admin delete another's shared note, never a Child", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const owner = await family.makeSignedInMember({ role: "child" });
    const first = await makeNote(family, owner, "First", { shared: true });
    const second = await makeNote(family, owner, "Second", { shared: true });

    expectProblem(
      await call(family, child, calls.deleteNote(first.id)),
      403,
      problemTypes.forbidden,
    );
    expect(await answered(call(family, owner, calls.getNote(first.id)))).toEqual(first);
    await expectStatus(call(family, parent, calls.deleteNote(first.id)), 204);
    await expectStatus(call(family, admin, calls.deleteNote(second.id)), 204);
    expect(await listedTitles(family, owner)).toEqual([]);
  });

  it("lets a Child delete their own note, private or shared", async () => {
    const family = await notesFamily();
    const child = await family.makeSignedInMember({ role: "child" });
    const own = await makeNote(family, child, "Private");
    const shared = await makeNote(family, child, "Shared", { shared: true });
    await expectStatus(call(family, child, calls.deleteNote(own.id)), 204);
    await expectStatus(call(family, child, calls.deleteNote(shared.id)), 204);
  });
});

describe("permissions", () => {
  it("lets view read and refuses it every write, on the member's own note too", async () => {
    const family = await notesFamily();
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const own = await makeNote(family, child, "Mine", { shared: true });
    await expectStatus(
      call(family, parent, {
        method: "PUT",
        url: `/api/v1/members/${child.member.id}/permissions`,
        payload: { permissions: { [NOTES_MODULE_KEY]: "view" } },
      }),
      200,
    );

    const routes = everyRoute(own.id);
    for (const route of routes.filter((each) => !each.writes)) {
      expect((await call(family, child, route.call)).statusCode, route.name).toBe(200);
    }
    for (const route of routes.filter((each) => each.writes)) {
      expectProblem(
        await call(family, child, route.call),
        403,
        problemTypes.modulePermissionTooLow,
      );
    }
    expect(await answered(call(family, child, calls.getNote(own.id)))).toEqual(own);
  });
});

describe("switched off", () => {
  it("answers every route module-switched-off, and keeps the notes for when it is on", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const note = await makeNote(family, admin, "Mine", { text: "kept" });

    await switchModule(family, admin, false);
    for (const route of [...everyRoute(note.id), ...folderRoutes(randomUUID())]) {
      expectProblem(await call(family, admin, route.call), 404, problemTypes.moduleSwitchedOff);
    }

    await switchModule(family, admin, true);
    expect(await answered(call(family, admin, calls.getNote(note.id)))).toEqual(note);
  });
});

describe("a removed member", () => {
  it("loses their private notes and leaves their shared ones under their name", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const own = await makeNote(family, child, "Private");
    const shared = await makeNote(family, child, "Shared", { shared: true });
    const savedByChild = await answered<Note>(
      call(family, child, calls.saveNote(shared.id, "Shared", "by the child")),
    );
    const parentsNote = await makeNote(family, parent, "Parent's", { shared: true });
    await answered(call(family, child, calls.saveNote(parentsNote.id, "Parent's", "edited")));

    await expectStatus(
      call(family, admin, { method: "DELETE", url: `/api/v1/members/${child.member.id}` }),
      204,
    );

    expect(await answered(call(family, parent, calls.getNote(shared.id)))).toEqual(savedByChild);
    expect(await answered<Note>(call(family, parent, calls.getNote(parentsNote.id)))).toMatchObject(
      { updatedBy: child.member.id },
    );
    expect(
      family.database.sqlite.prepare("SELECT count(*) AS n FROM notes WHERE id = ?").get(own.id),
    ).toEqual({ n: 0 });
  });
});

describe("another family's notes", () => {
  it("are never listed, and answer not-found by id", async () => {
    const family = await notesFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { sqlite } = family.database;
    const otherFamily = randomUUID();
    const otherMember = randomUUID();
    const otherNote = randomUUID();
    const at = family.clock.now().getTime();
    sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, 'stranger', 'Stranger', 'parent', 1, ?, 'red')",
      )
      .run(otherMember, otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO notes (id, family_id, owner_id, title, text, shared, created_at, updated_at, updated_by) VALUES (?, ?, ?, 'Theirs', 'text', 1, ?, ?, ?)",
      )
      .run(otherNote, otherFamily, otherMember, at, at, otherMember);

    expect(await listedTitles(family, parent)).toEqual([]);
    for (const route of noteRoutes(otherNote)) {
      expectProblem(await call(family, parent, route.call), 404, problemTypes.notFound);
    }
    // Nothing of theirs changed.
    expect(sqlite.prepare("SELECT title, shared FROM notes WHERE id = ?").get(otherNote)).toEqual({
      title: "Theirs",
      shared: 1,
    });
  });
});

describe("live events", () => {
  it("sends a private note's changes to its owner alone, and a shared note's to everyone with view", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const toModule = { audience: { kind: "module" } };
    const toOwner = { audience: { kind: "members", memberIds: [owner.member.id] } };

    const note = await makeNote(family, owner, "Mine");
    await answered(call(family, owner, calls.saveNote(note.id, "Mine", "text")));
    await answered(call(family, owner, calls.makeNotePrivate(note.id)));
    await answered(call(family, owner, calls.shareNote(note.id)));
    await answered(call(family, owner, calls.shareNote(note.id)));
    await answered(call(family, parent, calls.saveNote(note.id, "Ours", "text", 2)));
    await answered(call(family, owner, calls.makeNotePrivate(note.id)));
    await answered(call(family, owner, calls.makeNotePrivate(note.id)));
    await expectStatus(call(family, owner, calls.deleteNote(note.id)), 204);
    const shared = await makeNote(family, owner, "Shared", { shared: true });
    await expectStatus(call(family, parent, calls.deleteNote(shared.id)), 204);
    // Reads publish nothing.
    await answered(call(family, owner, calls.listNotes()));

    expect(family.published).toEqual([
      { event: { type: noteCreatedEvent.type, noteId: note.id }, options: toOwner },
      {
        event: {
          type: noteSavedEvent.type,
          noteId: note.id,
          savedBy: owner.member.id,
          version: 2,
        },
        options: toOwner,
      },
      { event: { type: noteShownEvent.type, noteId: note.id }, options: toModule },
      {
        event: {
          type: noteSavedEvent.type,
          noteId: note.id,
          savedBy: parent.member.id,
          version: 3,
        },
        options: toModule,
      },
      { event: { type: noteHiddenEvent.type, noteId: note.id }, options: toModule },
      { event: { type: noteDeletedEvent.type, noteId: note.id }, options: toOwner },
      { event: { type: noteCreatedEvent.type, noteId: shared.id }, options: toOwner },
      { event: { type: noteShownEvent.type, noteId: shared.id }, options: toModule },
      { event: { type: noteDeletedEvent.type, noteId: shared.id }, options: toModule },
    ]);
  });

  it("publishes nothing for a change refused", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const child = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "Mine", { shared: true });
    family.published.splice(0);

    expectProblem(
      await call(family, child, calls.deleteNote(note.id)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(await call(family, child, calls.shareNote(note.id)), 403, problemTypes.forbidden);
    expectProblem(
      await call(family, owner, calls.saveNote(note.id, "", "")),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, owner, calls.getNote(randomUUID())),
      404,
      problemTypes.notFound,
    );
    expect(family.published).toEqual([]);
  });
});

async function makeFolder(
  family: Family,
  member: SignedInTestMember,
  name: string,
  colour = "blue",
): Promise<NoteFolder> {
  return answered<NoteFolder>(call(family, member, calls.makeNoteFolder(name, colour)), 201);
}

async function notesListed(
  family: Family,
  member: SignedInTestMember,
  query = "",
): Promise<NoteSummary[]> {
  return (await answered<{ notes: NoteSummary[] }>(call(family, member, calls.listNotes(query))))
    .notes;
}

async function foldersOf(family: Family, member: SignedInTestMember): Promise<NoteFolder[]> {
  return (await answered<{ folders: NoteFolder[] }>(call(family, member, calls.listNoteFolders())))
    .folders;
}

async function giveView(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
): Promise<void> {
  await expectStatus(
    call(family, admin, {
      method: "PUT",
      url: `/api/v1/members/${member.member.id}/permissions`,
      payload: { permissions: { [NOTES_MODULE_KEY]: "view" } },
    }),
    200,
  );
}

describe("folders", () => {
  it("are made, renamed, recoloured and deleted by their member, with their note counts", async () => {
    const family = await notesFamily();
    const member = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, member, "Mine");

    const folder = await makeFolder(family, member, "  Recipes ", "green");
    expect(folder).toEqual({
      id: expect.any(String),
      name: "Recipes",
      colour: "green",
      noteCount: 0,
    });
    await answered(call(family, member, calls.fileNote(note.id, folder.id)));

    const renamed = await answered<NoteFolder>(
      call(family, member, calls.changeNoteFolder(folder.id, "Cooking", "pink")),
    );
    expect(renamed).toEqual({ ...folder, name: "Cooking", colour: "pink", noteCount: 1 });
    // Names may repeat; the older folder comes first.
    family.clock.advance({ minutes: 1 });
    const second = await makeFolder(family, member, "Cooking");
    expect(await foldersOf(family, member)).toEqual([renamed, second]);

    await expectStatus(call(family, member, calls.deleteNoteFolder(folder.id)), 204);
    expect(await foldersOf(family, member)).toEqual([second]);
    // Its notes move to No folder; they are never deleted.
    expect(await answered(call(family, member, calls.getNote(note.id)))).toMatchObject({
      id: note.id,
      folderId: null,
    });
    expect((await notesListed(family, member, "?folder=none")).map((each) => each.id)).toEqual([
      note.id,
    ]);
  });

  it("refuses a name empty or over 40 characters, and a colour that isn't a member colour", async () => {
    const family = await notesFamily();
    const member = await family.makeSignedInMember({ role: "parent" });
    const folder = await makeFolder(family, member, "Home");
    for (const refused of [
      calls.makeNoteFolder("   "),
      calls.makeNoteFolder("x".repeat(41)),
      calls.makeNoteFolder("Home", "black"),
      calls.changeNoteFolder(folder.id, ""),
    ]) {
      expectProblem(await call(family, member, refused), 400, problemTypes.validationFailed);
    }
  });

  it("are never seen or used by another member, answering not-found", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const folder = await makeFolder(family, owner, "Mine");
    const shared = await makeNote(family, admin, "Shared", { shared: true });

    expect(await foldersOf(family, admin)).toEqual([]);
    for (const refused of [
      calls.changeNoteFolder(folder.id, "Taken"),
      calls.deleteNoteFolder(folder.id),
      calls.fileNote(shared.id, folder.id),
      calls.listNotes(`?folder=${folder.id}`),
    ]) {
      expectProblem(await call(family, admin, refused), 404, problemTypes.notFound);
    }
    expect(await foldersOf(family, owner)).toEqual([folder]);
  });
});

describe("filing, pins and archive", () => {
  it("lists pinned notes first under the caller's own filing, and archiving unpins", async () => {
    const family = await notesFamily();
    const member = await family.makeSignedInMember({ role: "parent" });
    const folder = await makeFolder(family, member, "Home");
    const first = await makeNote(family, member, "First");
    family.clock.advance({ minutes: 1 });
    const second = await makeNote(family, member, "Second");
    family.clock.advance({ minutes: 1 });
    await makeNote(family, member, "Third");

    const pinned = await answered<Note>(call(family, member, calls.pinNote(first.id)));
    expect(pinned).toEqual({ ...first, pinned: true });
    await answered(call(family, member, calls.fileNote(second.id, folder.id)));
    expect((await notesListed(family, member)).map((note) => note.title)).toEqual([
      "First",
      "Third",
      "Second",
    ]);
    expect(
      (await notesListed(family, member, `?folder=${folder.id}`)).map((note) => note.title),
    ).toEqual(["Second"]);

    const archivedNote = await answered<Note>(call(family, member, calls.archiveNote(first.id)));
    expect(archivedNote).toMatchObject({ pinned: false, archived: true });
    expect((await notesListed(family, member)).map((note) => note.title)).toEqual([
      "Third",
      "Second",
    ]);
    expect((await notesListed(family, member, "?archived=true")).map((note) => note.title)).toEqual(
      ["First"],
    );

    await answered(call(family, member, calls.unarchiveNote(first.id)));
    await answered(call(family, member, calls.unpinNote(first.id)));
    expect(await answered(call(family, member, calls.getNote(first.id)))).toEqual(first);
  });

  it("never changes another member's notes page", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "child" });
    const older = await makeNote(family, owner, "Older", { shared: true });
    family.clock.advance({ minutes: 1 });
    const newer = await makeNote(family, owner, "Newer", { shared: true });
    const before = await notesListed(family, owner);
    const folder = await makeFolder(family, other, "Theirs");

    await answered(call(family, other, calls.pinNote(older.id)));
    await answered(call(family, other, calls.fileNote(older.id, folder.id)));
    await answered(call(family, other, calls.archiveNote(newer.id)));

    expect(await notesListed(family, owner)).toEqual(before);
    expect(await answered(call(family, owner, calls.getNote(older.id)))).toEqual(older);
    expect((await notesListed(family, other)).map((note) => note.title)).toEqual(["Older"]);
  });

  it("hides another member's filing of a note made private, and brings it back unchanged when shared again", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "Shared", { shared: true });
    const folder = await makeFolder(family, other, "Theirs");
    await answered(call(family, other, calls.fileNote(note.id, folder.id)));
    const filed = await answered<Note>(call(family, other, calls.pinNote(note.id)));

    await answered(call(family, owner, calls.makeNotePrivate(note.id)));
    expect(await notesListed(family, other)).toEqual([]);
    expect(await foldersOf(family, other)).toEqual([{ ...folder, noteCount: 0 }]);
    for (const refused of [calls.pinNote(note.id), calls.fileNote(note.id, null)]) {
      expectProblem(await call(family, other, refused), 404, problemTypes.notFound);
    }

    await answered(call(family, owner, calls.shareNote(note.id)));
    expect(await answered(call(family, other, calls.getNote(note.id)))).toEqual(filed);
    expect(await foldersOf(family, other)).toEqual([{ ...folder, noteCount: 1 }]);
  });

  it("lets a member with view make folders and file, pin and archive, but not set a colour", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const viewer = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, admin, "Shared", { shared: true });
    await giveView(family, admin, viewer);

    const folder = await makeFolder(family, viewer, "Mine");
    await answered(call(family, viewer, calls.changeNoteFolder(folder.id, "Renamed", "red")));
    await answered(call(family, viewer, calls.fileNote(note.id, folder.id)));
    await answered(call(family, viewer, calls.pinNote(note.id)));
    const archivedNote = await answered<Note>(call(family, viewer, calls.archiveNote(note.id)));
    expect(archivedNote).toMatchObject({ folderId: folder.id, pinned: false, archived: true });
    await expectStatus(call(family, viewer, calls.deleteNoteFolder(folder.id)), 204);

    expectProblem(
      await call(family, viewer, calls.recolourNote(note.id, "red")),
      403,
      problemTypes.modulePermissionTooLow,
    );
    expect(await answered<Note>(call(family, admin, calls.getNote(note.id)))).toMatchObject({
      colour: null,
    });
  });
});

describe("a note's colour", () => {
  it("is the same for everyone and isn't a save", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const other = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "Shared", { shared: true });
    family.clock.advance({ minutes: 5 });

    const coloured = await answered<Note>(call(family, other, calls.recolourNote(note.id, "teal")));
    expect(coloured).toEqual({ ...note, colour: "teal" });
    expect(await answered<Note>(call(family, owner, calls.getNote(note.id)))).toEqual(coloured);
    expect((await notesListed(family, owner))[0]).toMatchObject({
      colour: "teal",
      updatedAt: note.updatedAt,
    });

    const cleared = await answered<Note>(call(family, owner, calls.recolourNote(note.id, null)));
    expect(cleared.colour).toBeNull();
    expectProblem(
      await call(family, owner, calls.recolourNote(note.id, "black")),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("a removed member's folders and filing", () => {
  it("go, with other members' filing of their private notes", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const parentsNote = await makeNote(family, admin, "Parent's", { shared: true });
    const childsNote = await makeNote(family, child, "Child's", { shared: true });
    const folder = await makeFolder(family, child, "Child's folder");
    await answered(call(family, child, calls.fileNote(parentsNote.id, folder.id)));
    await answered(call(family, admin, calls.pinNote(childsNote.id)));
    await answered(call(family, child, calls.makeNotePrivate(childsNote.id)));

    await expectStatus(
      call(family, admin, { method: "DELETE", url: `/api/v1/members/${child.member.id}` }),
      204,
    );

    const count = (table: string) =>
      family.database.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get();
    expect(count("note_folders")).toEqual({ n: 0 });
    expect(count("note_filings")).toEqual({ n: 0 });
  });
});

describe("filing and folder events", () => {
  it("go to the member alone, and a colour to the note's audience", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "child" });
    const toModule = { audience: { kind: "module" } };
    const toOwner = { audience: { kind: "members", memberIds: [owner.member.id] } };
    const toOther = { audience: { kind: "members", memberIds: [other.member.id] } };
    const own = await makeNote(family, owner, "Private");
    const shared = await makeNote(family, owner, "Shared", { shared: true });
    family.published.splice(0);

    await answered(call(family, owner, calls.recolourNote(own.id, "red")));
    await answered(call(family, owner, calls.recolourNote(own.id, "red")));
    await answered(call(family, other, calls.recolourNote(shared.id, "blue")));
    const folder = await makeFolder(family, other, "Theirs");
    await answered(call(family, other, calls.changeNoteFolder(folder.id, "Renamed")));
    await answered(call(family, other, calls.fileNote(shared.id, folder.id)));
    await answered(call(family, other, calls.pinNote(shared.id)));
    await answered(call(family, other, calls.archiveNote(shared.id)));
    await expectStatus(call(family, other, calls.deleteNoteFolder(folder.id)), 204);
    await answered(call(family, other, calls.listNoteFolders()));

    const filed = { event: { type: noteFiledEvent.type, noteId: shared.id }, options: toOther };
    expect(family.published).toEqual([
      { event: { type: noteRecolouredEvent.type, noteId: own.id }, options: toOwner },
      { event: { type: noteRecolouredEvent.type, noteId: shared.id }, options: toModule },
      { event: { type: folderSavedEvent.type, folderId: folder.id }, options: toOther },
      { event: { type: folderSavedEvent.type, folderId: folder.id }, options: toOther },
      filed,
      filed,
      filed,
      { event: { type: folderDeletedEvent.type, folderId: folder.id }, options: toOther },
    ]);
  });
});

describe("saving at the same time", () => {
  it("refuses a save from an older version, saving nothing, and saves one from the note's version", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "Shared", { text: "first", shared: true });
    const savedByOther = await answered<Note>(
      call(family, other, calls.saveNote(note.id, "Shared", "theirs", 1)),
    );
    family.published.splice(0);

    expectProblem(
      await call(family, owner, calls.saveNote(note.id, "Shared", "mine", 1)),
      409,
      problemTypes.noteSavedSince,
    );
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(savedByOther);
    expect(family.published).toEqual([]);

    family.clock.advance({ minutes: 1 });
    const saved = await answered<Note>(
      call(family, owner, calls.saveNote(note.id, "Shared", "mine", 2)),
    );
    expect(saved).toMatchObject({ text: "mine", version: 3, updatedBy: owner.member.id });
    expect(family.published).toEqual([
      {
        event: { type: noteSavedEvent.type, noteId: note.id, savedBy: owner.member.id, version: 3 },
        options: { audience: { kind: "module" } },
      },
    ]);
  });
});

/** The fields of a checklist event on the item of the note. */
function onItem(noteId: string, itemId: string): { noteId: string; itemId: string } {
  return { noteId, itemId };
}

async function addItem(
  family: Family,
  member: SignedInTestMember,
  noteId: string,
  text: string,
  options: { readonly indent?: number; readonly afterItemId?: string | null } = {},
): Promise<ChecklistItem> {
  return answered<ChecklistItem>(
    call(family, member, calls.addChecklistItem(noteId, text, options)),
    201,
  );
}

async function itemsOf(
  family: Family,
  member: SignedInTestMember,
  noteId: string,
): Promise<ChecklistItem[]> {
  return (
    await answered<{ items: ChecklistItem[] }>(
      call(family, member, calls.listChecklistItems(noteId)),
    )
  ).items;
}

describe("a note's checklist", () => {
  it("adds, changes, ticks, moves and deletes items in their order, leaving the note's version", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const other = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "Packing", { shared: true });
    const addedAt = family.clock.now().toISOString();

    const socks = await addItem(family, owner, note.id, "  Socks ");
    expect(socks).toEqual({
      id: expect.any(String),
      noteId: note.id,
      text: "Socks",
      indent: 0,
      position: 0,
      tickedBy: null,
      tickedAt: null,
      addedBy: owner.member.id,
      addedAt,
      updatedBy: owner.member.id,
      updatedAt: addedAt,
    });
    const shoes = await addItem(family, owner, note.id, "Shoes");
    const bag = await addItem(family, other, note.id, "Bag", { afterItemId: null });
    const laces = await addItem(family, other, note.id, "Laces", {
      afterItemId: shoes.id,
      indent: 1,
    });
    const placed = await itemsOf(family, other, note.id);
    expect(placed.map((item) => [item.text, item.position, item.indent])).toEqual([
      ["Bag", 0, 0],
      ["Socks", 1, 0],
      ["Shoes", 2, 0],
      ["Laces", 3, 1],
    ]);

    family.clock.advance({ minutes: 1 });
    const now = family.clock.now().toISOString();
    expect(
      await answered(
        call(family, other, calls.changeChecklistItem(socks.id, { text: "Wool socks", indent: 1 })),
      ),
    ).toEqual({
      ...socks,
      text: "Wool socks",
      indent: 1,
      position: 1,
      updatedBy: other.member.id,
      updatedAt: now,
    });
    const ticked = await answered<ChecklistItem>(
      call(family, other, calls.tickChecklistItem(laces.id)),
    );
    expect(ticked).toEqual({ ...laces, tickedBy: other.member.id, tickedAt: now });
    // A second tick keeps the first.
    family.clock.advance({ minutes: 1 });
    expect(await answered(call(family, owner, calls.tickChecklistItem(laces.id)))).toEqual(ticked);

    const moved = await answered<ChecklistItem>(
      call(family, owner, calls.moveChecklistItem(bag.id, laces.id)),
    );
    expect(moved).toMatchObject({ position: 3, updatedBy: owner.member.id });
    await expectStatus(call(family, owner, calls.deleteChecklistItem(shoes.id)), 204);
    expect(
      (await itemsOf(family, owner, note.id)).map((item) => [item.text, item.position]),
    ).toEqual([
      ["Wool socks", 0],
      ["Laces", 1],
      ["Bag", 2],
    ]);
    expect(
      (await notesListed(family, owner)).map(({ checklistCount, checklistTickedCount }) => ({
        checklistCount,
        checklistTickedCount,
      })),
    ).toEqual([{ checklistCount: 3, checklistTickedCount: 1 }]);

    const unticked = await answered<ChecklistItem>(
      call(family, owner, calls.untickChecklistItem(laces.id)),
    );
    expect(unticked).toMatchObject({ tickedBy: null, tickedAt: null });
    expect(await answered(call(family, owner, calls.untickChecklistItem(laces.id)))).toEqual(
      unticked,
    );
    // No item change is a save of the note.
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(note);
  });

  it("refuses an item's text empty or over 200 characters, an indent over 1, and a place not on the checklist", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "List");
    const other = await makeNote(family, owner, "Other");
    const item = await addItem(family, owner, note.id, "Milk");
    const elsewhere = await addItem(family, owner, other.id, "Bread");

    for (const refused of [
      calls.addChecklistItem(note.id, "   "),
      calls.addChecklistItem(note.id, "x".repeat(201)),
      calls.addChecklistItem(note.id, "Eggs", { indent: 2 }),
      calls.addChecklistItem(note.id, "Eggs", { afterItemId: elsewhere.id }),
      calls.changeChecklistItem(item.id, {}),
      calls.changeChecklistItem(item.id, { text: "" }),
      calls.moveChecklistItem(item.id, item.id),
      calls.moveChecklistItem(item.id, elsewhere.id),
    ]) {
      expectProblem(await call(family, owner, refused), 400, problemTypes.validationFailed);
    }
    expect(await itemsOf(family, owner, note.id)).toEqual([item]);
  });

  it("is made with its note in one request, in its order, and version 1 holds it", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });

    const note = await answered<Note>(
      call(
        family,
        owner,
        calls.createNoteWithChecklist("Packing", [
          { text: " Socks ", indent: 0 },
          { text: "Wool", indent: 1 },
          { text: "Shoes" },
        ]),
      ),
      201,
    );
    expect(note.version).toBe(1);
    expect((await itemsOf(family, owner, note.id)).map((item) => [item.text, item.indent])).toEqual(
      [
        ["Socks", 0],
        ["Wool", 1],
        ["Shoes", 0],
      ],
    );
    const [first] = await versionsOf(family, owner, note.id);
    const version = await answered<NoteVersionDetails>(
      call(family, owner, calls.getNoteVersion(note.id, first?.id ?? "")),
    );
    expect(version.number).toBe(1);
    expect(version.checklistItems.map((item) => [item.text, item.indent, item.position])).toEqual([
      ["Socks", 0, 0],
      ["Wool", 1, 1],
      ["Shoes", 0, 2],
    ]);

    const untitled = await answered<Note>(
      call(family, owner, calls.createNoteWithChecklist("", [{ text: "Milk" }])),
      201,
    );
    expect(untitled.title).toBe("");
  });

  it("refuses a new note's checklist over 200 items or with an item empty, making no note", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const tooMany = Array.from({ length: CHECKLIST_MAX_ITEMS + 1 }, () => ({ text: "x" }));

    for (const refused of [
      calls.createNoteWithChecklist("Too many", tooMany),
      calls.createNoteWithChecklist("Empty item", [{ text: "Milk" }, { text: "  " }]),
      calls.createNoteWithChecklist("Too deep", [{ text: "Milk", indent: 2 }]),
      calls.createNoteWithChecklist("", []),
    ]) {
      expectProblem(await call(family, owner, refused), 400, problemTypes.validationFailed);
    }
    expect(await listedTitles(family, owner)).toEqual([]);
  });

  it("answers an unknown item not-found", async () => {
    const family = await notesFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    for (const route of itemRoutes(randomUUID())) {
      expectProblem(await call(family, parent, route.call), 404, problemTypes.notFound);
    }
  });

  it("answers a private note's items not-found to anyone but its owner", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const owner = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "Diary");
    const item = await addItem(family, owner, note.id, "Secret");

    for (const refused of [
      calls.listChecklistItems(note.id),
      calls.addChecklistItem(note.id, "Mine"),
      ...itemRoutes(item.id).map((route) => route.call),
    ]) {
      expectProblem(await call(family, admin, refused), 404, problemTypes.notFound);
    }
    expect(await itemsOf(family, owner, note.id)).toEqual([item]);
  });

  it("lets view list a shared note's items, and refuses it every change, a tick too", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const viewer = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, admin, "Shared", { shared: true });
    const item = await addItem(family, admin, note.id, "Milk");
    await giveView(family, admin, viewer);

    expect(await itemsOf(family, viewer, note.id)).toEqual([item]);
    for (const route of itemRoutes(item.id)) {
      expectProblem(
        await call(family, viewer, route.call),
        403,
        problemTypes.modulePermissionTooLow,
      );
    }
    expect(await itemsOf(family, admin, note.id)).toEqual([item]);
  });

  it("is deleted with its note", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "List");
    await addItem(family, owner, note.id, "Milk");

    await expectStatus(call(family, owner, calls.deleteNote(note.id)), 204);

    expect(
      family.database.sqlite.prepare("SELECT count(*) AS n FROM note_checklist_items").get(),
    ).toEqual({ n: 0 });
  });
});

describe("checklist events", () => {
  it("go to a private note's owner alone and a shared note's module, with none for a change that changed nothing", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const other = await family.makeSignedInMember({ role: "parent" });
    const toModule = { audience: { kind: "module" } };
    const toOwner = { audience: { kind: "members", memberIds: [owner.member.id] } };
    const own = await makeNote(family, owner, "Private");
    const shared = await makeNote(family, owner, "Shared", { shared: true });
    family.published.splice(0);

    const first = await addItem(family, owner, own.id, "First");
    const second = await addItem(family, owner, own.id, "Second");
    await answered(call(family, owner, calls.changeChecklistItem(first.id, { indent: 1 })));
    await answered(call(family, owner, calls.changeChecklistItem(first.id, { indent: 1 })));
    await answered(call(family, owner, calls.tickChecklistItem(first.id)));
    await answered(call(family, owner, calls.tickChecklistItem(first.id)));
    await answered(call(family, owner, calls.untickChecklistItem(first.id)));
    await answered(call(family, owner, calls.untickChecklistItem(first.id)));
    await answered(call(family, owner, calls.moveChecklistItem(first.id, second.id)));
    await answered(call(family, owner, calls.moveChecklistItem(first.id, second.id)));
    await expectStatus(call(family, owner, calls.deleteChecklistItem(first.id)), 204);
    const sharedItem = await addItem(family, other, shared.id, "Ours");
    await answered(call(family, other, calls.tickChecklistItem(sharedItem.id)));
    await answered(call(family, owner, calls.listChecklistItems(shared.id)));

    expect(family.published).toEqual([
      {
        event: { type: checklistItemAddedEvent.type, ...onItem(own.id, first.id) },
        options: toOwner,
      },
      {
        event: { type: checklistItemAddedEvent.type, ...onItem(own.id, second.id) },
        options: toOwner,
      },
      {
        event: { type: checklistItemChangedEvent.type, ...onItem(own.id, first.id) },
        options: toOwner,
      },
      {
        event: { type: checklistItemTickedEvent.type, ...onItem(own.id, first.id) },
        options: toOwner,
      },
      {
        event: { type: checklistItemUntickedEvent.type, ...onItem(own.id, first.id) },
        options: toOwner,
      },
      {
        event: { type: checklistItemMovedEvent.type, ...onItem(own.id, first.id) },
        options: toOwner,
      },
      {
        event: { type: checklistItemDeletedEvent.type, ...onItem(own.id, first.id) },
        options: toOwner,
      },
      {
        event: { type: checklistItemAddedEvent.type, ...onItem(shared.id, sharedItem.id) },
        options: toModule,
      },
      {
        event: { type: checklistItemTickedEvent.type, ...onItem(shared.id, sharedItem.id) },
        options: toModule,
      },
    ]);
  });
});

describe("a removed member's checklists", () => {
  it("go with their private notes, and every item on a shared note stays, theirs too", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const own = await makeNote(family, child, "Private");
    await addItem(family, child, own.id, "Secret");
    const shared = await makeNote(family, admin, "Shared", { shared: true });
    await addItem(family, child, shared.id, "Added by the child");
    const tickedByChild = await addItem(family, admin, shared.id, "Ticked by the child");
    const ticked = await answered<ChecklistItem>(
      call(family, child, calls.tickChecklistItem(tickedByChild.id)),
    );

    await expectStatus(
      call(family, admin, { method: "DELETE", url: `/api/v1/members/${child.member.id}` }),
      204,
    );

    const kept = await itemsOf(family, admin, shared.id);
    expect(kept.map((item) => item.text)).toEqual(["Added by the child", "Ticked by the child"]);
    expect(kept[1]).toEqual(ticked);
    expect(
      family.database.sqlite
        .prepare("SELECT count(*) AS n FROM note_checklist_items WHERE note_id = ?")
        .get(own.id),
    ).toEqual({ n: 0 });
  });
});

async function versionsOf(
  family: Family,
  member: SignedInTestMember,
  noteId: string,
): Promise<NoteVersionEntry[]> {
  return (
    await answered<{ versions: NoteVersionEntry[] }>(
      call(family, member, calls.listNoteVersions(noteId)),
    )
  ).versions;
}

/** The numbers of the note's versions, newest first. */
async function versionNumbers(
  family: Family,
  member: SignedInTestMember,
  noteId: string,
): Promise<number[]> {
  return (await versionsOf(family, member, noteId)).map((version) => version.number);
}

/** Past the 10 minutes a member's saves fold into one version. */
const pastFolding = { minutes: 11 };

describe("a note's history", () => {
  it("records making a note and each change to its content, never a tick, filing, pin, archive, colour or sharing", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const madeAt = family.clock.now().toISOString();
    const note = await makeNote(family, owner, "List", { text: "shop" });

    const [first] = await versionsOf(family, owner, note.id);
    expect(await versionsOf(family, owner, note.id)).toEqual([
      {
        id: expect.any(String),
        number: 1,
        kind: "save",
        restoredFromNumber: null,
        savedBy: owner.member.id,
        savedAt: madeAt,
        title: "List",
      },
    ]);
    expect(
      await answered(call(family, owner, calls.getNoteVersion(note.id, first?.id ?? ""))),
    ).toEqual({ ...first, text: "shop", checklistItems: [] });

    const changes: Call[] = [];
    family.clock.advance(pastFolding);
    const milk = await addItem(family, owner, note.id, "Milk");
    family.clock.advance(pastFolding);
    const eggs = await addItem(family, owner, note.id, "Eggs");
    changes.push(
      calls.changeChecklistItem(milk.id, { text: "Oat milk" }),
      calls.changeChecklistItem(milk.id, { indent: 1 }),
      calls.moveChecklistItem(milk.id, eggs.id),
      calls.saveNote(note.id, "Shopping", "shop", 1),
    );
    for (const change of changes) {
      family.clock.advance(pastFolding);
      await answered(call(family, owner, change));
    }
    expect(await versionNumbers(family, owner, note.id)).toEqual([7, 6, 5, 4, 3, 2, 1]);

    // None of these is a change to the note's content.
    family.clock.advance(pastFolding);
    const folder = await answered<NoteFolder>(
      call(family, owner, calls.makeNoteFolder("Home")),
      201,
    );
    for (const other of [
      calls.changeChecklistItem(milk.id, { text: "Oat milk", indent: 1 }),
      calls.moveChecklistItem(milk.id, eggs.id),
      calls.tickChecklistItem(milk.id),
      calls.untickChecklistItem(milk.id),
      calls.fileNote(note.id, folder.id),
      calls.pinNote(note.id),
      calls.archiveNote(note.id),
      calls.unarchiveNote(note.id),
      calls.recolourNote(note.id, "teal"),
      calls.shareNote(note.id),
      calls.makeNotePrivate(note.id),
    ]) {
      family.clock.advance(pastFolding);
      await answered(call(family, owner, other));
    }
    expect(await versionNumbers(family, owner, note.id)).toEqual([7, 6, 5, 4, 3, 2, 1]);

    family.clock.advance(pastFolding);
    await expectStatus(call(family, owner, calls.deleteChecklistItem(eggs.id)), 204);
    const versions = await versionsOf(family, owner, note.id);
    expect(versions.map((version) => version.number)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    const [latest, beforeDelete] = versions;
    expect(
      await answered<NoteVersionDetails>(
        call(family, owner, calls.getNoteVersion(note.id, beforeDelete?.id ?? "")),
      ),
    ).toMatchObject({
      title: "Shopping",
      checklistItems: [
        { id: eggs.id, text: "Eggs", indent: 0, position: 0, ticked: false },
        { id: milk.id, text: "Oat milk", indent: 1, position: 1, ticked: false },
      ],
    });
    expect(
      await answered<NoteVersionDetails>(
        call(family, owner, calls.getNoteVersion(note.id, latest?.id ?? "")),
      ),
    ).toMatchObject({
      checklistItems: [{ id: milk.id, text: "Oat milk", indent: 1, position: 0, ticked: false }],
    });
  });

  it("folds a member's changes within 10 minutes of the version's first save, and starts a new one for another member", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "Plans", { shared: true });

    family.clock.advance({ minutes: 4 });
    await answered(call(family, owner, calls.saveNote(note.id, "Weekend plans")));
    family.clock.advance({ minutes: 5 });
    const foldedAt = family.clock.now().toISOString();
    const item = await addItem(family, owner, note.id, "Picnic");
    await answered(call(family, owner, calls.tickChecklistItem(item.id)));
    const [folded] = await versionsOf(family, owner, note.id);
    expect(folded).toMatchObject({ number: 1, title: "Weekend plans", savedAt: foldedAt });
    expect(
      await answered<NoteVersionDetails>(
        call(family, owner, calls.getNoteVersion(note.id, folded?.id ?? "")),
      ),
    ).toMatchObject({ checklistItems: [{ id: item.id, ticked: false }] });

    // Ten minutes from the version's first save, the next change adds a version.
    family.clock.advance({ minutes: 1 });
    await answered(call(family, owner, calls.saveNote(note.id, "Plans", "", 2)));
    family.clock.advance({ minutes: 1 });
    await answered(call(family, other, calls.saveNote(note.id, "Our plans", "", 3)));
    family.clock.advance({ minutes: 1 });
    await answered(call(family, owner, calls.saveNote(note.id, "My plans", "", 4)));

    const versions = await versionsOf(family, owner, note.id);
    expect(versions.map(({ number, title, savedBy }) => ({ number, title, savedBy }))).toEqual([
      { number: 4, title: "My plans", savedBy: owner.member.id },
      { number: 3, title: "Our plans", savedBy: other.member.id },
      { number: 2, title: "Plans", savedBy: owner.member.id },
      { number: 1, title: "Weekend plans", savedBy: owner.member.id },
    ]);
  });

  it("keeps a note's newest 20 versions", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "Version 1");
    for (let version = 2; version <= 22; version += 1) {
      family.clock.advance(pastFolding);
      await answered(
        call(family, owner, calls.saveNote(note.id, `Version ${version}`, "", version - 1)),
      );
    }

    const versions = await versionsOf(family, owner, note.id);
    expect(versions).toHaveLength(20);
    expect(versions[0]).toMatchObject({ number: 22, title: "Version 22" });
    expect(versions.at(-1)).toMatchObject({ number: 3, title: "Version 3" });
  });

  it("is seen by whoever sees the note, and hidden again once the note is made private", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const note = await makeNote(family, owner, "Diary");
    const [version] = await versionsOf(family, owner, note.id);
    const versionId = version?.id ?? "";
    const routes = [
      calls.listNoteVersions(note.id),
      calls.getNoteVersion(note.id, versionId),
      calls.restoreNoteVersion(note.id, versionId),
    ];
    for (const route of routes) {
      expectProblem(await call(family, parent, route), 404, problemTypes.notFound);
    }

    await answered(call(family, owner, calls.shareNote(note.id)));
    expect(await versionsOf(family, parent, note.id)).toEqual([version]);
    await answered(call(family, parent, calls.getNoteVersion(note.id, versionId)));

    await answered(call(family, owner, calls.makeNotePrivate(note.id)));
    for (const route of routes) {
      expectProblem(await call(family, parent, route), 404, problemTypes.notFound);
    }
  });

  it("lets view read a shared note's history and refuses it a restore", async () => {
    const family = await notesFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, parent, "Shared", { shared: true });
    await expectStatus(
      call(family, parent, {
        method: "PUT",
        url: `/api/v1/members/${child.member.id}/permissions`,
        payload: { permissions: { [NOTES_MODULE_KEY]: "view" } },
      }),
      200,
    );

    const [version] = await versionsOf(family, child, note.id);
    const versionId = version?.id ?? "";
    await answered(call(family, child, calls.getNoteVersion(note.id, versionId)));
    expectProblem(
      await call(family, child, calls.restoreNoteVersion(note.id, versionId)),
      403,
      problemTypes.modulePermissionTooLow,
    );
  });

  it("answers another note's version, or an unknown one, not-found", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "Mine");
    const other = await makeNote(family, owner, "Other");
    const [othersVersion] = await versionsOf(family, owner, other.id);

    for (const versionId of [othersVersion?.id ?? "", randomUUID()]) {
      expectProblem(
        await call(family, owner, calls.getNoteVersion(note.id, versionId)),
        404,
        problemTypes.notFound,
      );
      expectProblem(
        await call(family, owner, calls.restoreNoteVersion(note.id, versionId)),
        404,
        problemTypes.notFound,
      );
    }
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(note);
  });

  it("restores a version's title, text and checklist, one version higher, adding a restore to the history", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const note = await makeNote(family, owner, "First", { text: "one" });
    const milk = await addItem(family, owner, note.id, "Milk");
    family.clock.advance(pastFolding);
    await answered(call(family, owner, calls.saveNote(note.id, "Second", "two", 1)));
    await expectStatus(call(family, owner, calls.deleteChecklistItem(milk.id)), 204);
    await addItem(family, owner, note.id, "Eggs");
    const [, first] = await versionsOf(family, owner, note.id);
    family.published.splice(0);

    family.clock.advance({ minutes: 1 });
    const restoredAt = family.clock.now().toISOString();
    const restored = await answered<Note>(
      call(family, owner, calls.restoreNoteVersion(note.id, first?.id ?? "")),
    );

    expect(restored).toEqual({
      ...note,
      title: "First",
      text: "one",
      updatedAt: restoredAt,
      version: 3,
    });
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(restored);
    // The item comes back with its id, as the version holds it, added again by the restore.
    expect(await itemsOf(family, owner, note.id)).toEqual([
      { ...milk, addedAt: restoredAt, updatedAt: restoredAt },
    ]);
    expect(await versionsOf(family, owner, note.id)).toEqual([
      {
        id: expect.any(String),
        number: 3,
        kind: "restore",
        restoredFromNumber: 1,
        savedBy: owner.member.id,
        savedAt: restoredAt,
        title: "First",
      },
      expect.objectContaining({ number: 2, kind: "save", title: "Second" }),
      first,
    ]);
    expect(family.published).toEqual([
      {
        event: { type: noteSavedEvent.type, noteId: note.id, savedBy: owner.member.id, version: 3 },
        options: { audience: { kind: "members", memberIds: [owner.member.id] } },
      },
    ]);

    // A save started before the restore is refused; nothing folds into the restore.
    expectProblem(
      await call(family, owner, calls.saveNote(note.id, "Second", "two", 2)),
      409,
      problemTypes.noteSavedSince,
    );
    await answered(call(family, owner, calls.saveNote(note.id, "Third", "one", 3)));
    expect(await versionNumbers(family, owner, note.id)).toEqual([4, 3, 2, 1]);
  });

  it("keeps a ticked item's tick when a restore leaves it on the checklist", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "List", { shared: true });
    const milk = await addItem(family, owner, note.id, "Milk");
    const [first] = await versionsOf(family, owner, note.id);
    family.clock.advance(pastFolding);
    await answered(call(family, owner, calls.changeChecklistItem(milk.id, { text: "Oat milk" })));
    const ticked = await answered<ChecklistItem>(
      call(family, other, calls.tickChecklistItem(milk.id)),
    );

    family.clock.advance({ minutes: 1 });
    await answered(call(family, other, calls.restoreNoteVersion(note.id, first?.id ?? "")));

    expect(await itemsOf(family, owner, note.id)).toEqual([
      {
        ...ticked,
        text: "Milk",
        updatedBy: other.member.id,
        updatedAt: family.clock.now().toISOString(),
      },
    ]);
  });

  it("is deleted with its note", async () => {
    const family = await notesFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const note = await makeNote(family, owner, "Gone");
    await addItem(family, owner, note.id, "Milk");
    family.clock.advance(pastFolding);
    await answered(call(family, owner, calls.saveNote(note.id, "Going")));

    await expectStatus(call(family, owner, calls.deleteNote(note.id)), 204);

    expect(family.database.sqlite.prepare("SELECT count(*) AS n FROM note_versions").get()).toEqual(
      { n: 0 },
    );
  });

  it("goes with a removed member's private notes, and keeps their versions of shared notes under their name", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const own = await makeNote(family, child, "Private");
    const shared = await makeNote(family, admin, "Shared", { shared: true });
    await answered(call(family, child, calls.saveNote(shared.id, "Shared", "by the child")));
    const before = await versionsOf(family, admin, shared.id);

    await expectStatus(
      call(family, admin, { method: "DELETE", url: `/api/v1/members/${child.member.id}` }),
      204,
    );

    const after = await versionsOf(family, admin, shared.id);
    expect(after).toEqual(before);
    expect(after[0]?.savedBy).toBe(child.member.id);
    expect(
      family.database.sqlite
        .prepare("SELECT count(*) AS n FROM note_versions WHERE note_id = ?")
        .get(own.id),
    ).toEqual({ n: 0 });
  });
});
