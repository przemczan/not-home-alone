import {
  memberColours,
  folderDeletedEvent,
  folderSavedEvent,
  notesEvents,
  noteDeletedEvent,
  noteHiddenEvent,
  noteSavedEvent,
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
import { noteFoldersQueryKey, noteQueryKey, notesQueryKey } from "./api/notes.ts";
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
const noteContent = z.strictObject({ title: z.string(), text: z.string() });

function summary({ text, ...rest }: Note): NoteSummary {
  return { ...rest, preview: text };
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
    "GET /api/v1/modules": () => ({ modules: [{ key: "notes", on: true, permission }] }),
    "GET /api/v1/members": () => ({ members }),
    [`GET ${FOLDERS}`]: () => ({ folders: [] }),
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

it("is the app's registered surface, after the shopping list", () => {
  expect(surfaces.map((surface) => surface.key)).toEqual(["shopping-list", "notes"]);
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
        notes: [note({ title: "" }), bensNote({ text: "Chess, then cards" }), cleos].map(summary),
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

describe("the note screen", () => {
  it("keeps a draft through a refetch, and saves it", async () => {
    let current = bensNote();
    const calls = stubApi({
      ...platform(),
      [`GET ${NOTES}/${BEN_NOTE_ID}`]: () => current,
      [`PUT ${NOTES}/${BEN_NOTE_ID}/content`]: (call) => {
        const { title, text } = noteContent.parse(call.body);
        current = bensNote({ title, text, updatedBy: ANNA });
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

    // Ben saves meanwhile: the note refetches, and the draft stays.
    current = bensNote({ title: "Games night", text: "Monopoly" });
    live.send({
      type: noteSavedEvent.type,
      occurredAt: AT,
      sequence: 3,
      noteId: BEN_NOTE_ID,
      savedBy: BEN,
    });
    await waitFor(() => {
      expect(queryClient.getQueryData<Note>(noteQueryKey(BEN_NOTE_ID))?.title).toBe("Games night");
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

/** An event naming Ben's note. */
const bensNoteEvent = (type: string): LiveEvent => ({
  type,
  occurredAt: AT,
  sequence: 5,
  noteId: BEN_NOTE_ID,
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
  const noteEventTypes = notesEvents
    .map((definition) => definition.type)
    .filter((type) => type !== folderSavedEvent.type && type !== folderDeletedEvent.type);

  it.each(noteEventTypes)("%s makes the notes, the folders and that note out of date", (type) => {
    const queriesOf = notesSurface.liveQueries?.[type];
    const fields =
      type === noteSavedEvent.type ? { noteId: NOTE_ID, savedBy: BEN } : { noteId: NOTE_ID };
    expect(queriesOf?.({ type, occurredAt: AT, sequence: 4, ...fields })).toEqual([
      notesQueryKey,
      noteFoldersQueryKey,
      noteQueryKey(NOTE_ID),
    ]);
    expect(notesQueryKey).toEqual(["notes", "list"]);
    expect(noteFoldersQueryKey).toEqual(["notes", "folders"]);
    expect(noteQueryKey(NOTE_ID)).toEqual(["notes", "note", NOTE_ID]);
  });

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
      "bg-surface",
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
