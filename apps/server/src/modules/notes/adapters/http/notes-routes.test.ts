import { randomUUID } from "node:crypto";
import {
  noteCreatedEvent,
  noteDeletedEvent,
  noteHiddenEvent,
  noteSavedEvent,
  noteShownEvent,
  NOTES_MODULE_KEY,
  problemMediaType,
  problemTypes,
  type Note,
  type NoteSummary,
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
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly url: string;
  readonly payload?: object;
}

const calls = {
  listNotes: (): Call => ({ method: "GET", url: "/api/v1/notes/notes" }),
  createNote: (title: string, text = ""): Call => ({
    method: "POST",
    url: "/api/v1/notes/notes",
    payload: { title, text },
  }),
  getNote: (noteId: string): Call => ({ method: "GET", url: `/api/v1/notes/notes/${noteId}` }),
  saveNote: (noteId: string, title: string, text = ""): Call => ({
    method: "PUT",
    url: `/api/v1/notes/notes/${noteId}/content`,
    payload: { title, text },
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
};

/** The seven routes, each on the given note. */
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
    });
    expect(await answered(call(family, owner, calls.getNote(note.id)))).toEqual(note);

    family.clock.advance({ minutes: 1 });
    const savedAt = family.clock.now().toISOString();
    const saved = await answered<Note>(call(family, owner, calls.saveNote(note.id, "", "- eggs")));
    expect(saved).toEqual({ ...note, title: "", text: "- eggs", updatedAt: savedAt });

    // Sharing isn't a save: who saved last, and when, stay.
    family.clock.advance({ minutes: 1 });
    const shared = await answered<Note>(call(family, owner, calls.shareNote(note.id)));
    expect(shared).toEqual({ ...saved, shared: true });

    // Once shared, another member with edit reads and saves it.
    expect(await answered(call(family, parent, calls.getNote(note.id)))).toEqual(shared);
    family.clock.advance({ minutes: 1 });
    const savedByParent = await answered<Note>(
      call(family, parent, calls.saveNote(note.id, "Shop", "- eggs")),
    );
    expect(savedByParent).toEqual({
      ...shared,
      title: "Shop",
      updatedAt: family.clock.now().toISOString(),
      updatedBy: parent.member.id,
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
    expect(listed.notes[0]).toEqual({ ...fields, preview: text.slice(0, 280) });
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
  it("answers all seven routes module-switched-off, and keeps the notes for when it is on", async () => {
    const family = await notesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const note = await makeNote(family, admin, "Mine", { text: "kept" });

    await switchModule(family, admin, false);
    for (const route of everyRoute(note.id)) {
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
    await answered(call(family, parent, calls.saveNote(note.id, "Ours", "text")));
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
        event: { type: noteSavedEvent.type, noteId: note.id, savedBy: owner.member.id },
        options: toOwner,
      },
      { event: { type: noteShownEvent.type, noteId: note.id }, options: toModule },
      {
        event: { type: noteSavedEvent.type, noteId: note.id, savedBy: parent.member.id },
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
