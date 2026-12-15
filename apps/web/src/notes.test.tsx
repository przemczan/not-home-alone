import {
  checklistItemAddedEvent,
  checklistItemChangedEvent,
  checklistItemDeletedEvent,
  checklistItemMovedEvent,
  checklistItemTickedEvent,
  checklistItemUntickedEvent,
  memberColours,
  folderDeletedEvent,
  folderSavedEvent,
  notesEvents,
  noteDeletedEvent,
  noteHiddenEvent,
  noteRecolouredEvent,
  noteSavedEvent,
  type ChecklistItem,
  type LiveEvent,
  type Member,
  type Note,
  type NoteSummary,
  type Permission,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import {
  checklistQueryKey,
  noteFoldersQueryKey,
  noteQueryKey,
  notesQueryKey,
  noteVersionsQueryKey,
} from "./api/notes.ts";
import { surfaces } from "./surfaces.ts";
import { notesSurface } from "./surfaces/notes/notes-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GONE = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const NOTE_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const BEN_NOTE_ID = "4fad8152-6071-4f90-a132-4d5e6f708192";
const CLEO_NOTE_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const FOLDER_ID = "61cfa374-8293-4b12-8354-6f708192a3b4";
const OTHER_FOLDER_ID = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const ITEM_IDS = [
  "83e1c596-a4b5-4d34-a576-8192a3b4c5d6",
  "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7",
  "a503e7b8-c6d7-4f56-8798-a3b4c5d6e7f8",
] as const;
const AT = "2026-12-12T10:00:00.000Z";
const NOTES = "/api/v1/notes/notes";
const FOLDERS = "/api/v1/notes/folders";

const members: readonly Member[] = [
  {
    id: ANNA,
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    state: "active",
    colour: "orange",
    avatarUrl: null,
    birthday: null,
  },
  {
    id: BEN,
    username: "ben",
    displayName: "Ben",
    role: "child",
    isAdmin: false,
    state: "active",
    colour: "green",
    avatarUrl: null,
    birthday: null,
  },
  {
    id: GONE,
    username: `removed:${GONE}`,
    displayName: "Cleo",
    role: "child",
    isAdmin: false,
    state: "removed",
    colour: "blue",
    avatarUrl: null,
    birthday: null,
  },
];

/** Anna's own private note. */
const note = (overrides: Partial<Note> = {}): Note => ({
  id: NOTE_ID,
  ownerId: ANNA,
  title: "Holidays",
  text: "Book the train",
  shared: false,
  createdAt: AT,
  updatedAt: AT,
  updatedBy: ANNA,
  colour: null,
  folderId: null,
  pinned: false,
  archived: false,
  version: 1,
  ...overrides,
});

/** Ben's note, shared with the family. */
const bensNote = (overrides: Partial<Note> = {}): Note =>
  note({
    id: BEN_NOTE_ID,
    ownerId: BEN,
    updatedBy: BEN,
    title: "Games",
    shared: true,
    ...overrides,
  });

/** A save's body, as the server reads it. */
const noteContent = z.strictObject({
  title: z.string(),
  text: z.string(),
  baseVersion: z.int(),
});

function summary({ text, ...rest }: Note, checklist = { count: 0, ticked: 0 }): NoteSummary {
  return {
    ...rest,
    preview: text,
    checklistCount: checklist.count,
    checklistTickedCount: checklist.ticked,
  };
}

const ben = {
  id: BEN,
  username: "ben",
  displayName: "Ben",
  role: "child",
  isAdmin: false,
} as const;

/** The server's answers every screen needs, with the member's permission on the module. */
function platform(permission: Permission = "edit", session = signedInAs()): ApiRoutes {
  return {
    "GET /api/v1/session": () => session,
    "GET /api/v1/modules": () => ({
      modules: [{ key: "notes", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    [`GET ${FOLDERS}`]: () => ({ folders: [] }),
    [`GET ${NOTES}/${NOTE_ID}/checklist-items`]: () => ({ items: [] }),
    [`GET ${NOTES}/${BEN_NOTE_ID}/checklist-items`]: () => ({ items: [] }),
  };
}

/** A live-updates client through which the test plays the server. */
function liveServer() {
  let callbacks: LiveUpdatesCallbacks | undefined;
  const createClient: LiveUpdatesClientFactory = (given) => {
    callbacks = given;
    return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
  };
  function send(event: LiveEvent): void {
    if (callbacks === undefined) throw new Error("No client was made.");
    const { onEvent } = callbacks;
    act(() => {
      onEvent(event);
    });
  }
  return { createClient, send };
}

it("is the app's registered surface, after the shopping list, the calendar, chat, tasks and rewards", () => {
  expect(surfaces.map((surface) => surface.key)).toEqual([
    "shopping-list",
    "calendar",
    "chat",
    "tasks",
    "rewards",
    "notes",
  ]);
  expect(surfaces).toContain(notesSurface);
});

describe("the notes screen", () => {
  it("shows each note with its title, preview, sharing and owner", async () => {
    const cleos = note({
      id: CLEO_NOTE_ID,
      ownerId: GONE,
      title: "Recipes",
      text: "",
      shared: true,
    });
    stubApi({
      ...platform(),
      [`GET ${NOTES}`]: () => ({
        notes: [note({ title: "" }), bensNote({ text: "Chess, then cards" }), cleos].map((shown) =>
          summary(shown),
        ),
      }),
    });
    renderApp("/notes", surfaces);

    const shown = await screen.findByRole("list", { name: "Notes" });
    const cards = within(shown).getAllByRole("listitem");
    expect(cards).toHaveLength(3);

    const own = within(cards[0]!).getByRole("link");
    expect(own).toHaveAttribute("href", `/notes/${NOTE_ID}`);
    expect(own).toHaveTextContent(/^Untitled/);
    expect(within(own).getByText("Book the train")).toBeVisible();
    expect(within(own).getByText("Private")).toBeInTheDocument();
    expect(within(own).queryByText(/^by /)).toBeNull();

    const bens = within(cards[1]!).getByRole("link");
    expect(bens).toHaveTextContent(/^Games/);
    expect(within(bens).getByText("Chess, then cards")).toBeVisible();
    expect(within(bens).getByText("Shared with the family")).toBeInTheDocument();
    expect(await within(bens).findByText("by Ben")).toBeVisible();

    expect(within(cards[2]!).getByText("by Cleo (removed)")).toBeVisible();
    expect(screen.getByRole("link", { name: "New note" })).toHaveAttribute("href", "/notes/new");
  });

  it("says when there are no notes yet", async () => {
    stubApi({ ...platform(), [`GET ${NOTES}`]: () => ({ notes: [] }) });
    renderApp("/notes", surfaces);

    expect(
      await screen.findByText(
        "There are no notes yet. A new note is private until you share it with the family.",
      ),
    ).toBeVisible();
  });
});

describe("a new note", () => {
  it("isn't sent empty, and opens once made", async () => {
    let made: Note | undefined;
    const calls = stubApi({
      ...platform(),
      [`POST ${NOTES}`]: () => {
        made = note({ title: "Shopping ideas", text: "" });
        return Response.json(made, { status: 201 });
      },
      [`GET ${NOTES}/${NOTE_ID}`]: () => made ?? problem("/problems/not-found", 404),
    });
    const { user, router } = renderApp("/notes/new", surfaces);

    const title = await screen.findByRole("textbox", { name: "Title" });
    expect(title).toHaveAttribute("maxLength", "200");
    expect(screen.getByRole("textbox", { name: "Text" })).toBeVisible();

    await user.type(title, "   ");
    await user.click(screen.getByRole("button", { name: "Save the note" }));
    expect(await screen.findByText("Give the note a title or some text.")).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(title, "Shopping ideas ");
    await user.click(screen.getByRole("button", { name: "Save the note" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Shopping ideas" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}`);
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      title: "Shopping ideas",
      text: "",
    });
  });
});

/** An event naming Ben's note. */
const bensNoteEvent = (type: string): LiveEvent => ({
  type,
  occurredAt: AT,
  sequence: 5,
  noteId: BEN_NOTE_ID,
});

describe("the note screen", () => {
  it("keeps a draft through a refetch, and saves it from the version it started", async () => {
    let current = bensNote();
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => current,
      [`PUT ${NOTES}/${BEN_NOTE_ID}/content`]: (call) => {
        const { title, text } = noteContent.parse(call.body);
        current = bensNote({ ...current, title, text, updatedBy: ANNA, version: 2 });
        return current;
      },
    });
    const live = liveServer();
    const { user, queryClient } = renderApp(`/notes/${BEN_NOTE_ID}`, surfaces, live.createClient);

    expect(await screen.findByRole("heading", { level: 1, name: "Games" })).toBeVisible();
    expect(await screen.findByText(/^Saved by Ben, /)).toBeVisible();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();

    const title = screen.getByRole("textbox", { name: "Title" });
    await user.clear(title);
    await user.type(title, "Board games");

    // Ben recolours it meanwhile: the note refetches, and the draft stays.
    current = bensNote({ colour: "red" });
    live.send(bensNoteEvent(noteRecolouredEvent.type));
    await waitFor(() => {
      expect(queryClient.getQueryData<Note>(noteQueryKey(BEN_NOTE_ID))?.colour).toBe("red");
    });
    expect(title).toHaveValue("Board games");
    expect(screen.getByRole("textbox", { name: "Text" })).toHaveTextContent("Book the train");

    await user.click(save);

    expect(await screen.findByRole("heading", { level: 1, name: "Board games" })).toBeVisible();
    expect(screen.getByText("Saved")).toHaveAttribute("role", "status");
    expect(await screen.findByText(/^Saved by Anna, /)).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      title: "Board games",
      text: "Book the train",
      baseVersion: 1,
    });
    expect(save).toBeDisabled();
  });

  it("shares the owner's note and makes it private again", async () => {
    let shared = false;
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}/${NOTE_ID}`]: () => note({ shared }),
      [`PUT ${NOTES}/${NOTE_ID}/shared`]: () => {
        shared = true;
        return note({ shared });
      },
      [`DELETE ${NOTES}/${NOTE_ID}/shared`]: () => {
        shared = false;
        return note({ shared });
      },
    });
    const { user } = renderApp(`/notes/${NOTE_ID}`, surfaces);

    const share = await screen.findByRole("switch", { name: "Share with the family" });
    expect(share).not.toBeChecked();
    expect(share).toHaveAccessibleDescription("Only you see this note.");

    await user.click(share);
    await waitFor(() => {
      expect(share).toBeChecked();
    });
    expect(share).toHaveAccessibleDescription("Everyone in the family sees this note.");

    await user.click(share);
    await waitFor(() => {
      expect(share).not.toBeChecked();
    });
    expect(
      calls.filter((call) => call.path.endsWith("/shared")).map((call) => call.method),
    ).toEqual(["PUT", "DELETE"]);
  });

  it("deletes the note once confirmed, and leads back to the notes", async () => {
    let deleted = false;
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}`]: () => ({ notes: deleted ? [] : [summary(note())] }),
      [`GET ${NOTES}/${NOTE_ID}`]: () => note(),
      [`DELETE ${NOTES}/${NOTE_ID}`]: () => {
        deleted = true;
        return new Response(null, { status: 204 });
      },
    });
    const { user, router } = renderApp(`/notes/${NOTE_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Delete the note" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this note?" });
    expect(dialog).toHaveAccessibleDescription(
      "Deleting is final: the note doesn't go to a bin and can't be brought back.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Delete the note" }));
    await user.click(
      within(screen.getByRole("dialog", { name: "Delete this note?" })).getByRole("button", {
        name: "Delete",
      }),
    );

    expect(await screen.findByText(/^There are no notes yet/)).toBeVisible();
    expect(router.state.location.pathname).toBe("/notes");
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("lets a Parent delete another's shared note, never share it", async () => {
    stubApi({ ...platform(), [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => bensNote() });
    renderApp(`/notes/${BEN_NOTE_ID}`, surfaces);

    expect(await screen.findByRole("button", { name: "Delete the note" })).toBeVisible();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("lets a Child edit another's shared note, never delete it", async () => {
    stubApi({
      ...platform("edit", signedInAs(ben)),
      [`GET ${NOTES}/${NOTE_ID}`]: () => note({ shared: true }),
    });
    renderApp(`/notes/${NOTE_ID}`, surfaces);

    expect(await screen.findByRole("textbox", { name: "Title" })).toHaveValue("Holidays");
    expect(screen.queryByRole("button", { name: "Delete the note" })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("says when there is no such note", async () => {
    stubApi(platform());
    renderApp(`/notes/${NOTE_ID}`, surfaces);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "There is no such note, or it isn't shared with you.",
    );
  });

  it("says when the note couldn't be loaded", async () => {
    stubApi({
      ...platform(),
      [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => problem("/problems/internal", 500),
    });
    renderApp(`/notes/${BEN_NOTE_ID}`, surfaces);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The note couldn't be loaded. Try again.",
    );
  });
});

describe("a note that leaves while open", () => {
  it("is no longer shared once its owner makes it private", async () => {
    stubApi({ ...platform(), [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => bensNote() });
    const live = liveServer();
    renderApp(`/notes/${BEN_NOTE_ID}`, surfaces, live.createClient);
    await screen.findByRole("heading", { level: 1, name: "Games" });

    // Another note's event changes nothing.
    live.send({ ...bensNoteEvent(noteHiddenEvent.type), noteId: NOTE_ID });
    expect(screen.getByRole("heading", { level: 1, name: "Games" })).toBeVisible();

    live.send(bensNoteEvent(noteHiddenEvent.type));
    expect(
      await screen.findByRole("heading", { level: 1, name: "This note is no longer shared." }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "All notes" })).toHaveAttribute("href", "/notes");
  });

  it("stays open for its owner, who made it private elsewhere", async () => {
    stubApi({
      ...platform("edit", signedInAs(ben)),
      [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => bensNote(),
    });
    const live = liveServer();
    renderApp(`/notes/${BEN_NOTE_ID}`, surfaces, live.createClient);
    await screen.findByRole("heading", { level: 1, name: "Games" });

    live.send(bensNoteEvent(noteHiddenEvent.type));
    expect(screen.getByRole("heading", { level: 1, name: "Games" })).toBeVisible();
    expect(screen.queryByText("This note is no longer shared.")).toBeNull();
  });

  it("says it was deleted", async () => {
    stubApi({ ...platform(), [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => bensNote() });
    const live = liveServer();
    renderApp(`/notes/${BEN_NOTE_ID}`, surfaces, live.createClient);
    await screen.findByRole("heading", { level: 1, name: "Games" });

    live.send(bensNoteEvent(noteDeletedEvent.type));
    expect(
      await screen.findByRole("heading", { level: 1, name: "This note was deleted." }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "All notes" })).toHaveAttribute("href", "/notes");
  });
});

describe("a member who may only view", () => {
  it("reads notes, with nothing to change them", async () => {
    stubApi({
      ...platform("view"),
      [`GET ${NOTES}`]: () => ({ notes: [summary(bensNote())] }),
      [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => bensNote({ text: "**Chess** first" }),
    });
    const { user } = renderApp("/notes", surfaces);

    await user.click(await screen.findByRole("link", { name: /^Games/ }));

    expect(await screen.findByRole("heading", { level: 1, name: "Games" })).toBeVisible();
    expect((await screen.findByText("Chess")).tagName).toBe("STRONG");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete the note" })).toBeNull();

    await user.click(screen.getByRole("link", { name: "All notes" }));
    expect(await screen.findByRole("list", { name: "Notes" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "New note" })).toBeNull();
  });
});

describe("the surface's live queries", () => {
  const checklistEventTypes: readonly string[] = [
    checklistItemAddedEvent,
    checklistItemChangedEvent,
    checklistItemTickedEvent,
    checklistItemUntickedEvent,
    checklistItemMovedEvent,
    checklistItemDeletedEvent,
  ].map((definition) => definition.type);
  const noteEventTypes = notesEvents
    .map((definition) => definition.type)
    .filter(
      (type) =>
        type !== folderSavedEvent.type &&
        type !== folderDeletedEvent.type &&
        type !== noteSavedEvent.type &&
        !checklistEventTypes.includes(type),
    );

  it.each(noteEventTypes)("%s makes the notes, the folders and that note out of date", (type) => {
    const queriesOf = notesSurface.liveQueries?.[type];
    expect(queriesOf?.({ type, occurredAt: AT, sequence: 4, noteId: NOTE_ID })).toEqual([
      notesQueryKey,
      noteFoldersQueryKey,
      noteQueryKey(NOTE_ID),
    ]);
    expect(notesQueryKey).toEqual(["notes", "list"]);
    expect(noteFoldersQueryKey).toEqual(["notes", "folders"]);
    expect(noteQueryKey(NOTE_ID)).toEqual(["notes", "note", NOTE_ID]);
  });

  it("a save makes the notes, the folders, the note's checklist and history out of date, the open note refetching itself", () => {
    const queriesOf = notesSurface.liveQueries?.[noteSavedEvent.type];
    expect(
      queriesOf?.({
        type: noteSavedEvent.type,
        occurredAt: AT,
        sequence: 4,
        noteId: NOTE_ID,
        savedBy: BEN,
        version: 2,
      }),
    ).toEqual([
      notesQueryKey,
      noteFoldersQueryKey,
      checklistQueryKey(NOTE_ID),
      noteVersionsQueryKey(NOTE_ID),
    ]);
    expect(noteVersionsQueryKey(NOTE_ID)).toEqual(["notes", "versions", NOTE_ID]);
  });

  it.each(checklistEventTypes)(
    "%s makes the notes, that checklist and the note's history out of date",
    (type) => {
      const queriesOf = notesSurface.liveQueries?.[type];
      expect(
        queriesOf?.({ type, occurredAt: AT, sequence: 4, noteId: NOTE_ID, itemId: ITEM_IDS[0] }),
      ).toEqual([notesQueryKey, checklistQueryKey(NOTE_ID), noteVersionsQueryKey(NOTE_ID)]);
      expect(checklistQueryKey(NOTE_ID)).toEqual(["notes", "checklist", NOTE_ID]);
    },
  );

  it.each([folderSavedEvent.type, folderDeletedEvent.type])(
    "%s makes the folders and the notes out of date",
    (type) => {
      const queriesOf = notesSurface.liveQueries?.[type];
      expect(queriesOf?.({ type, occurredAt: AT, sequence: 4, folderId: FOLDER_ID })).toEqual([
        noteFoldersQueryKey,
        notesQueryKey,
      ]);
    },
  );

  it("refetches the notes and folders alone for an event it can't read", () => {
    const queriesOf = notesSurface.liveQueries?.[noteDeletedEvent.type];
    expect(
      queriesOf?.({
        type: noteDeletedEvent.type,
        occurredAt: AT,
        sequence: 4,
        noteId: "not-an-id",
      }),
    ).toEqual([notesQueryKey, noteFoldersQueryKey]);
  });
});

describe("folders, pins and archive", () => {
  const folders = [
    { id: FOLDER_ID, name: "Trips", colour: "teal", noteCount: 1 },
    { id: OTHER_FOLDER_ID, name: "School", colour: "pink", noteCount: 0 },
  ] as const;

  it("shows the folder bar, and the pinned notes under Pinned before the Other ones", async () => {
    const calls = stubApi({
      ...platform(),
      [`GET ${FOLDERS}`]: () => ({ folders }),
      [`GET ${NOTES}`]: (call) =>
        call.query.get("folder") === FOLDER_ID
          ? { notes: [summary(note({ folderId: FOLDER_ID }))] }
          : { notes: [summary(bensNote({ pinned: true, colour: "red" })), summary(note())] },
    });
    const { user } = renderApp("/notes", surfaces);

    const bar = await screen.findByRole("navigation", { name: "Folders" });
    expect(await within(bar).findByRole("link", { name: "Trips" })).toBeVisible();
    expect(
      within(bar)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["All notes", "No folder", "Trips", "School", "Archive"]);
    expect(within(bar).getByRole("link", { name: "All notes" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const pinned = await screen.findByRole("region", { name: "Pinned" });
    const bens = within(pinned).getByRole("link", { name: /^Games/ });
    expect(within(bens).getByText("Pinned")).toBeInTheDocument();
    expect(bens.parentElement).toHaveClass("bg-member-red-subtle");
    const other = screen.getByRole("region", { name: "Other" });
    expect(within(other).getByRole("link", { name: /^Holidays/ }).parentElement).toHaveClass(
      "bg-card",
    );
    expect(calls.find((call) => call.path === NOTES)?.query.get("archived")).toBe("false");

    await user.click(within(bar).getByRole("link", { name: "Trips" }));
    expect(await screen.findByRole("list", { name: "Notes" })).toBeVisible();
    expect(within(bar).getByRole("link", { name: "Trips" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      calls
        .filter((call) => call.path === NOTES)
        .at(-1)
        ?.query.get("folder"),
    ).toBe(FOLDER_ID);
  });

  it("opens the Archive from its address", async () => {
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}`]: () => ({ notes: [] }),
    });
    renderApp("/notes?archived=1", surfaces);

    expect(await screen.findByText("There are no archived notes.")).toBeVisible();
    expect(calls.find((call) => call.path === NOTES)?.query.get("archived")).toBe("true");
  });

  it("makes a folder and opens it", async () => {
    let made = false;
    const calls = stubApi({
      ...platform(),
      [`GET ${FOLDERS}`]: () => ({ folders: made ? [folders[0]] : [] }),
      [`POST ${FOLDERS}`]: () => {
        made = true;
        return new Response(JSON.stringify(folders[0]), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      },
      [`GET ${NOTES}`]: () => ({ notes: [] }),
    });
    const { user } = renderApp("/notes", surfaces);

    await user.click(await screen.findByRole("button", { name: "New folder" }));
    const dialog = await screen.findByRole("dialog", { name: "New folder" });
    await user.click(within(dialog).getByRole("button", { name: "Make the folder" }));
    expect(within(dialog).getByText("Give the folder a name.")).toBeVisible();

    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "  Trips ");
    await user.click(within(dialog).getByRole("radio", { name: "Teal" }));
    await user.click(within(dialog).getByRole("button", { name: "Make the folder" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Trips",
      colour: "teal",
    });
    expect(await screen.findByText("There are no notes here yet.")).toBeVisible();
  });

  it("deletes a folder once told its notes move to No folder", async () => {
    let deleted = false;
    const calls = stubApi({
      ...platform(),
      [`GET ${FOLDERS}`]: () => ({ folders: deleted ? [] : [folders[0]] }),
      [`DELETE ${FOLDERS}/${FOLDER_ID}`]: () => {
        deleted = true;
        return new Response(null, { status: 204 });
      },
      [`GET ${NOTES}`]: () => ({ notes: [] }),
    });
    const { user } = renderApp(`/notes?folder=${FOLDER_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Folder Trips" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete the folder" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete the folder Trips?" });
    expect(
      within(dialog).getByText("Its notes move to No folder; none of them is deleted."),
    ).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "All notes" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("pins, archives and moves a note from its card, with no colour for a member who may only view", async () => {
    let filed = note({ ownerId: BEN, shared: true });
    const calls = stubApi({
      ...platform("view"),
      [`GET ${FOLDERS}`]: () => ({ folders }),
      [`GET ${NOTES}`]: () => ({ notes: [summary(filed)] }),
      [`PUT ${NOTES}/${NOTE_ID}/pin`]: () => (filed = { ...filed, pinned: true }),
      [`PUT ${NOTES}/${NOTE_ID}/archived`]: () =>
        (filed = { ...filed, pinned: false, archived: true }),
      [`PUT ${NOTES}/${NOTE_ID}/folder`]: (call) =>
        (filed = {
          ...filed,
          folderId: z.object({ folderId: z.uuid() }).parse(call.body).folderId,
        }),
    });
    const { user } = renderApp("/notes", surfaces);

    await user.click(await screen.findByRole("button", { name: "Note actions" }));
    expect(screen.queryByRole("menuitem", { name: "Colour" })).toBeNull();
    await user.click(screen.getByRole("menuitem", { name: "Pin" }));
    expect(await screen.findByRole("region", { name: "Pinned" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Note actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Move to folder" }));
    const dialog = await screen.findByRole("dialog", { name: "Move to folder" });
    expect(within(dialog).getByRole("radio", { name: "No folder" })).toBeChecked();
    await user.click(await within(dialog).findByRole("radio", { name: "School" }));
    await user.click(within(dialog).getByRole("button", { name: "Move" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    await user.click(screen.getByRole("button", { name: "Note actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Archive" }));
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Pinned" })).toBeNull();
    });

    expect(
      calls.filter((call) => call.method === "PUT").map((call) => [call.path, call.body]),
    ).toEqual([
      [`${NOTES}/${NOTE_ID}/pin`, undefined],
      [`${NOTES}/${NOTE_ID}/folder`, { folderId: OTHER_FOLDER_ID }],
      [`${NOTES}/${NOTE_ID}/archived`, undefined],
    ]);
  });
});

describe("a note's colour", () => {
  it("is set on the note's screen by a member who may edit, for everyone", async () => {
    let shown = bensNote();
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => shown,
      [`PUT ${NOTES}/${BEN_NOTE_ID}/colour`]: (call) => {
        shown = { ...shown, ...z.object({ colour: z.enum(memberColours) }).parse(call.body) };
        return shown;
      },
    });
    const { user } = renderApp(`/notes/${BEN_NOTE_ID}`, surfaces);

    const colours = await screen.findByRole("radiogroup", { name: "Colour" });
    expect(within(colours).getByRole("radio", { name: "No colour" })).toBeChecked();
    await user.click(within(colours).getByRole("radio", { name: "Violet" }));

    await waitFor(() => {
      expect(within(colours).getByRole("radio", { name: "Violet" })).toBeChecked();
    });
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ colour: "violet" });
  });

  it("isn't offered to a member who may only view", async () => {
    stubApi({
      ...platform("view"),
      [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => bensNote({ colour: "pink" }),
    });
    const { user } = renderApp(`/notes/${BEN_NOTE_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Games" })).toBeVisible();
    expect(screen.queryByRole("radiogroup", { name: "Colour" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Note actions" }));
    expect(screen.getByRole("menuitem", { name: "Pin" })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "Colour" })).toBeNull();
  });
});

/** Ben saving his note, as version 2. */
const savedByBen = (savedBy = BEN): LiveEvent => ({
  ...bensNoteEvent(noteSavedEvent.type),
  savedBy,
  version: 2,
});

describe("another member's save", () => {
  it("reloads a note with no changes quietly, and says who saved it", async () => {
    let current = bensNote();
    stubApi({ ...platform(), [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => current });
    const live = liveServer();
    renderApp(`/notes/${BEN_NOTE_ID}`, surfaces, live.createClient);
    await screen.findByRole("heading", { level: 1, name: "Games" });
    await screen.findByText(/^Saved by Ben, /);

    current = bensNote({ title: "Games night", version: 2 });
    live.send(savedByBen());

    expect(await screen.findByRole("heading", { level: 1, name: "Games night" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Games night");
    expect(screen.getByText("Saved by Ben")).toBeVisible();
  });

  it("shows no banner for the member's own save", async () => {
    let current = bensNote();
    stubApi({ ...platform(), [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => current });
    const live = liveServer();
    renderApp(`/notes/${BEN_NOTE_ID}`, surfaces, live.createClient);
    await screen.findByRole("heading", { level: 1, name: "Games" });
    await screen.findByText(/^Saved by Ben, /);

    // Anna saved it on another device.
    current = bensNote({ title: "Games night", updatedBy: ANNA, version: 2 });
    live.send(savedByBen(ANNA));

    expect(await screen.findByRole("heading", { level: 1, name: "Games night" })).toBeVisible();
    expect(screen.queryByText("Saved by Anna")).toBeNull();
    expect(screen.queryByText(/^Anna saved this note/)).toBeNull();
  });

  it("never overwrites a draft, and warns that saving will ask what to keep", async () => {
    let current = bensNote();
    const calls = stubApi({ ...platform(), [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => current });
    const live = liveServer();
    const { user, queryClient } = renderApp(`/notes/${BEN_NOTE_ID}`, surfaces, live.createClient);
    const title = await screen.findByRole("textbox", { name: "Title" });
    await screen.findByText(/^Saved by Ben, /);
    await user.clear(title);
    await user.type(title, "Board games");
    const loads = calls.filter((call) => call.path === `${NOTES}/${BEN_NOTE_ID}`).length;

    current = bensNote({ title: "Games night", version: 2 });
    live.send(savedByBen());

    expect(
      await screen.findByText(
        "Ben saved this note. Your changes aren't saved yet: saving them will ask which to keep.",
      ),
    ).toBeVisible();
    expect(title).toHaveValue("Board games");
    expect(queryClient.getQueryData<Note>(noteQueryKey(BEN_NOTE_ID))?.title).toBe("Games");
    expect(calls.filter((call) => call.path === `${NOTES}/${BEN_NOTE_ID}`)).toHaveLength(loads);
  });
});

/**
 * Anna edits Ben's note while Ben saves it as version 2, then saves: the server refuses hers,
 * as the version it started from is 1.
 */
async function conflict(extra: ApiRoutes = {}) {
  let current = bensNote();
  const calls = stubApi({
    ...platform(),
    [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => current,
    [`PUT ${NOTES}/${BEN_NOTE_ID}/content`]: (call) => {
      const { title, text, baseVersion } = noteContent.parse(call.body);
      if (baseVersion !== current.version) return problem("/problems/note-saved-since", 409);
      current = bensNote({ title, text, updatedBy: ANNA, version: current.version + 1 });
      return current;
    },
    ...extra,
  });
  const rendered = renderApp(`/notes/${BEN_NOTE_ID}`, surfaces);
  const { user } = rendered;
  const title = await screen.findByRole("textbox", { name: "Title" });
  await screen.findByText(/^Saved by Ben, /);
  await user.clear(title);
  await user.type(title, "Board games");

  current = bensNote({ title: "Games night", text: "Monopoly", version: 2 });
  await user.click(screen.getByRole("button", { name: "Save" }));

  const panel = await screen.findByRole("region", {
    name: "This note was saved while you were editing",
  });
  return { ...rendered, calls, title, panel };
}

describe("a save refused as saved since", () => {
  it("shows the newer title and text, read-only, beside the member's draft", async () => {
    const { panel, title } = await conflict();

    expect(within(panel).getByText("Saved by Ben while you were editing")).toBeVisible();
    expect(within(panel).getByText("Games night")).toBeVisible();
    expect(within(panel).getByText("Monopoly")).toBeVisible();
    expect(within(panel).queryByRole("textbox")).toBeNull();
    expect(title).toHaveValue("Board games");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("saves the member's own over it, from the newer version", async () => {
    const { user, calls, panel } = await conflict();

    await user.click(within(panel).getByRole("button", { name: "Save mine over it" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Board games" })).toBeVisible();
    expect(screen.queryByRole("region", { name: /^This note was saved/ })).toBeNull();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
      { title: "Board games", text: "Book the train", baseVersion: 1 },
      { title: "Board games", text: "Book the train", baseVersion: 2 },
    ]);
  });

  it("keeps the member's own as a new private note, and opens it", async () => {
    const made = note({ title: "Board games" });
    const { user, calls, panel, router, queryClient } = await conflict({
      [`POST ${NOTES}`]: () => Response.json(made, { status: 201 }),
      [`GET ${NOTES}/${NOTE_ID}`]: () => made,
    });

    await user.click(within(panel).getByRole("button", { name: "Keep mine as a new note" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Board games" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}`);
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      title: "Board games",
      text: "Book the train",
    });
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(1);
    expect(queryClient.getQueryData<Note>(noteQueryKey(BEN_NOTE_ID))?.title).toBe("Games night");
  });

  it("discards the member's own for the newer version", async () => {
    const { user, calls, panel, title } = await conflict();

    await user.click(within(panel).getByRole("button", { name: "Discard mine" }));

    expect(title).toHaveValue("Games night");
    expect(screen.getByRole("heading", { level: 1, name: "Games night" })).toBeVisible();
    expect(screen.queryByRole("region", { name: /^This note was saved/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(1);
  });
});

const CHECKLIST = `${NOTES}/${NOTE_ID}/checklist-items`;
const ITEMS = "/api/v1/notes/checklist-items";

/** An item of Anna's note's checklist, not ticked. */
const checklistItem = (
  id: string,
  text: string,
  overrides: Partial<ChecklistItem> = {},
): ChecklistItem => ({
  id,
  noteId: NOTE_ID,
  text,
  indent: 0,
  position: 0,
  tickedBy: null,
  tickedAt: null,
  addedBy: ANNA,
  addedAt: AT,
  updatedBy: ANNA,
  updatedAt: AT,
  ...overrides,
});

const newItem = z.object({
  text: z.string(),
  indent: z.int().default(0),
  afterItemId: z.uuid().nullable().optional(),
});
const itemChange = z.object({ text: z.string().optional(), indent: z.int().optional() });
const itemPosition = z.object({ afterItemId: z.uuid().nullable() });

/** The ids the fake server gives the items it adds, in turn. */
const ADDED_IDS = [
  "b614f8c9-d7e8-4067-98a9-b4c5d6e7f809",
  "c72509da-e8f9-4178-89ba-c5d6e7f8091a",
] as const;

/** Plays the server for Anna's note's checklist, starting with the given items. */
function checklistServer(initial: readonly ChecklistItem[]) {
  let items = [...initial];
  let added = 0;
  const update = (id: string, change: (item: ChecklistItem) => ChecklistItem) => {
    items = items.map((item) => (item.id === id ? change(item) : item));
    return items.find((item) => item.id === id);
  };
  const perItem = [...ITEM_IDS, ...ADDED_IDS].flatMap((id): [string, ApiRoutes[string]][] => [
    [
      `PATCH ${ITEMS}/${id}`,
      (call) => {
        const { text, indent } = itemChange.parse(call.body);
        return update(id, (item) => ({
          ...item,
          text: text ?? item.text,
          indent: indent ?? item.indent,
        }));
      },
    ],
    [`PUT ${ITEMS}/${id}/ticked`, () => update(id, (item) => ({ ...item, tickedBy: ANNA }))],
    [`DELETE ${ITEMS}/${id}/ticked`, () => update(id, (item) => ({ ...item, tickedBy: null }))],
    [
      `PUT ${ITEMS}/${id}/position`,
      (call) => {
        const { afterItemId } = itemPosition.parse(call.body);
        const moved = items.find((item) => item.id === id);
        if (moved === undefined) return problem("/problems/not-found", 404);
        const rest = items.filter((item) => item.id !== id);
        const at = afterItemId === null ? 0 : rest.findIndex((item) => item.id === afterItemId) + 1;
        items = rest.toSpliced(at, 0, moved);
        return moved;
      },
    ],
    [
      `DELETE ${ITEMS}/${id}`,
      () => {
        items = items.filter((item) => item.id !== id);
        return new Response(null, { status: 204 });
      },
    ],
  ]);
  const routes: ApiRoutes = {
    [`GET ${CHECKLIST}`]: () => ({ items }),
    [`POST ${CHECKLIST}`]: (call) => {
      const body = newItem.parse(call.body);
      const id = ADDED_IDS[added];
      if (id === undefined) throw new Error("No id left for a new item.");
      added += 1;
      const item = checklistItem(id, body.text, { indent: body.indent });
      const at =
        body.afterItemId === undefined
          ? items.length
          : body.afterItemId === null
            ? 0
            : items.findIndex((other) => other.id === body.afterItemId) + 1;
      items = items.toSpliced(at, 0, item);
      return Response.json(item, { status: 201 });
    },
    ...Object.fromEntries(perItem),
  };
  return { routes, texts: () => items.map((item) => item.text) };
}

const [MILK_ID, EGGS_ID] = ITEM_IDS;

/** The checkboxes of the checklist, by the text that names them, in their order. */
function shownItems(): (string | null)[] {
  return within(screen.getByRole("list", { name: "Checklist" }))
    .getAllByRole("checkbox")
    .map((checkbox) => checkbox.getAttribute("aria-label"));
}

describe("a note's checklist", () => {
  it("shows its items under the text, ticks one at once and names who ticked", async () => {
    const server = checklistServer([
      checklistItem(MILK_ID, "Milk", { tickedBy: GONE, tickedAt: AT }),
      checklistItem(EGGS_ID, "Eggs", { indent: 1 }),
    ]);
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}/${NOTE_ID}`]: () => note(),
      ...server.routes,
    });
    const { user } = renderApp(`/notes/${NOTE_ID}`, surfaces);

    const milk = await screen.findByRole("checkbox", { name: "Milk" });
    expect(milk).toBeChecked();
    expect(milk).toHaveAccessibleDescription("Ticked by Cleo (removed)");
    const eggs = screen.getByRole("checkbox", { name: "Eggs" });
    expect(eggs).not.toBeChecked();
    expect(eggs.closest("li")).toHaveClass("pl-8");
    expect(screen.queryByRole("button", { name: "Add checklist" })).toBeNull();

    await user.click(eggs);
    await waitFor(() => {
      expect(eggs).toBeChecked();
    });
    expect(eggs).toHaveAccessibleDescription("Ticked by Anna");
    await user.click(milk);
    await waitFor(() => {
      expect(milk).not.toBeChecked();
    });
    expect(
      calls.filter((call) => call.path.endsWith("/ticked")).map((call) => [call.method, call.path]),
    ).toEqual([
      ["PUT", `${ITEMS}/${EGGS_ID}/ticked`],
      ["DELETE", `${ITEMS}/${MILK_ID}/ticked`],
    ]);
  });

  it("is driven by the keyboard: Enter, Tab, Shift+Tab, Alt+arrows and Backspace", async () => {
    const server = checklistServer([
      checklistItem(MILK_ID, "Milk"),
      checklistItem(EGGS_ID, "Eggs"),
    ]);
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}/${NOTE_ID}`]: () => note(),
      ...server.routes,
    });
    const { user } = renderApp(`/notes/${NOTE_ID}`, surfaces);
    await screen.findByRole("checkbox", { name: "Milk" });
    const [milkText] = screen.getAllByRole("textbox", { name: "Item text" });

    // Enter opens an item under it at its indent; the text changed saves as it loses the focus.
    await user.click(milkText!);
    await user.type(milkText!, " and oats{Enter}");
    const [inserted] = screen.getAllByRole("textbox", { name: "Add an item" });
    expect(inserted).toHaveFocus();
    await user.type(inserted!, "Bread{Enter}");
    await waitFor(() => {
      expect(shownItems()).toEqual(["Milk and oats", "Bread", "Eggs"]);
    });
    await waitFor(() => {
      expect(screen.getAllByRole("textbox", { name: "Add an item" })[0]).toHaveFocus();
    });
    await user.keyboard("{Escape}");
    expect(screen.getAllByRole("textbox", { name: "Add an item" })).toHaveLength(1);

    await user.click(screen.getAllByRole("textbox", { name: "Item text" })[2]!);
    await user.keyboard("{Tab}");
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Eggs" }).closest("li")).toHaveClass("pl-8");
    });
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Eggs" }).closest("li")).not.toHaveClass("pl-8");
    });

    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    await waitFor(() => {
      expect(shownItems()).toEqual(["Milk and oats", "Eggs", "Bread"]);
    });
    await waitFor(() => {
      expect(screen.getAllByRole("textbox", { name: "Item text" })[1]).toHaveFocus();
    });
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await waitFor(() => {
      expect(shownItems()).toEqual(["Milk and oats", "Bread", "Eggs"]);
    });

    const breadText = screen.getAllByRole("textbox", { name: "Item text" })[1]!;
    await user.clear(breadText);
    await user.keyboard("{Backspace}");
    await waitFor(() => {
      expect(shownItems()).toEqual(["Milk and oats", "Eggs"]);
    });
    await waitFor(() => {
      expect(screen.getAllByRole("textbox", { name: "Item text" })[0]).toHaveFocus();
    });

    expect(
      calls
        .filter((call) => call.path.startsWith(ITEMS) || call.method === "POST")
        .map((call) => [call.method, call.path.replace(`${ITEMS}/`, ""), call.body]),
    ).toEqual([
      ["PATCH", MILK_ID, { text: "Milk and oats" }],
      ["POST", CHECKLIST, { text: "Bread", indent: 0, afterItemId: MILK_ID }],
      ["PATCH", EGGS_ID, { indent: 1 }],
      ["PATCH", EGGS_ID, { indent: 0 }],
      ["PUT", `${EGGS_ID}/position`, { afterItemId: MILK_ID }],
      ["PUT", `${EGGS_ID}/position`, { afterItemId: ADDED_IDS[0] }],
      ["DELETE", ADDED_IDS[0], undefined],
    ]);
  });

  it("indents, moves and deletes an item from its menu", async () => {
    const server = checklistServer([
      checklistItem(MILK_ID, "Milk"),
      checklistItem(EGGS_ID, "Eggs"),
    ]);
    stubApi({ ...platform(), [`GET ${NOTES}/${NOTE_ID}`]: () => note(), ...server.routes });
    const { user } = renderApp(`/notes/${NOTE_ID}`, surfaces);
    await screen.findByRole("checkbox", { name: "Milk" });

    await user.click(screen.getByRole("button", { name: "More for Milk" }));
    expect(screen.getByRole("menuitem", { name: "Move up" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("menuitem", { name: "Outdent" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(screen.getByRole("menuitem", { name: "Indent" }));
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Milk" }).closest("li")).toHaveClass("pl-8");
    });

    await user.click(screen.getByRole("button", { name: "More for Milk" }));
    await user.click(screen.getByRole("menuitem", { name: "Move down" }));
    await waitFor(() => {
      expect(shownItems()).toEqual(["Eggs", "Milk"]);
    });

    await user.click(screen.getByRole("button", { name: "More for Milk" }));
    await user.click(screen.getByRole("menuitem", { name: "Move up" }));
    await waitFor(() => {
      expect(shownItems()).toEqual(["Milk", "Eggs"]);
    });

    await user.click(screen.getByRole("button", { name: "More for Eggs" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    await waitFor(() => {
      expect(shownItems()).toEqual(["Milk"]);
    });
    expect(server.texts()).toEqual(["Milk"]);
  });

  it("starts on a note without one, its new item's input focused", async () => {
    const server = checklistServer([]);
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}/${NOTE_ID}`]: () => note(),
      ...server.routes,
    });
    const { user } = renderApp(`/notes/${NOTE_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Add checklist" }));
    const input = screen.getByRole("textbox", { name: "Add an item" });
    expect(input).toHaveFocus();
    await user.type(input, "Milk{Enter}");

    expect(await screen.findByRole("checkbox", { name: "Milk" })).toBeVisible();
    expect(input).toHaveValue("");
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      text: "Milk",
      indent: 0,
    });
  });

  it("is read-only for a member who may only view", async () => {
    const server = checklistServer([
      checklistItem(MILK_ID, "Milk", { tickedBy: BEN, tickedAt: AT }),
    ]);
    stubApi({
      ...platform("view"),
      [`GET ${NOTES}/${NOTE_ID}`]: () => note({ shared: true, ownerId: BEN }),
      ...server.routes,
    });
    renderApp(`/notes/${NOTE_ID}`, surfaces);

    const milk = await screen.findByRole("checkbox", { name: "Milk" });
    expect(milk).toBeDisabled();
    expect(await screen.findByText("Ticked by Ben")).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "More for Milk" })).toBeNull();
  });

  it("offers no checklist to start to a member who may only view", async () => {
    stubApi({
      ...platform("view"),
      [`GET ${NOTES}/${NOTE_ID}`]: () => note({ shared: true, ownerId: BEN }),
    });
    renderApp(`/notes/${NOTE_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Holidays" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add checklist" })).toBeNull();
  });

  it("is made from the notes screen as a new note, ready for its first item", async () => {
    let made: Note | undefined;
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}`]: () => ({ notes: [] }),
      [`POST ${NOTES}`]: () => {
        made = note({ title: "Checklist", text: "" });
        return Response.json(made, { status: 201 });
      },
      [`GET ${NOTES}/${NOTE_ID}`]: () => made ?? problem("/problems/not-found", 404),
    });
    const { user, router } = renderApp("/notes", surfaces);

    await user.click(await screen.findByRole("button", { name: "New checklist" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Checklist" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}`);
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Add an item" })).toHaveFocus();
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      title: "Checklist",
      text: "",
    });
  });

  it("is counted on the note's card", async () => {
    stubApi({
      ...platform(),
      [`GET ${NOTES}`]: () => ({
        notes: [summary(note(), { count: 3, ticked: 1 }), summary(bensNote())],
      }),
    });
    renderApp("/notes", surfaces);

    expect(await screen.findByText("1 of 3 done")).toBeVisible();
    expect(screen.getAllByText(/ done$/)).toHaveLength(1);
  });
});
