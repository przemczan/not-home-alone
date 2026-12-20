import {
  noteDeletedEvent,
  noteSavedEvent,
  type ChecklistItem,
  type LiveEvent,
  type Member,
  type Note,
  type NoteVersionDetails,
  type NoteVersionEntry,
  type Permission,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { noteQueryKey } from "./api/notes.ts";
import { surfaces } from "./surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GONE = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const NOTE_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const VERSION_IDS = [
  "b614f8c9-d7e8-4a67-98a9-b4c5d6e7f809",
  "c725a9da-e8f9-4b78-a9ba-c5d6e7f8091a",
  "d836baeb-f90a-4c89-8acb-d6e7f8091a2b",
] as const;
const ITEM_IDS = [
  "83e1c596-a4b5-4d34-a576-8192a3b4c5d6",
  "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7",
] as const;
const AT = "2026-12-12T10:00:00.000Z";
const NOTE = `/api/v1/notes/notes/${NOTE_ID}`;
const VERSIONS = `${NOTE}/versions`;

const member = (id: string, displayName: string, state: Member["state"] = "active"): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role: "parent",
  isAdmin: false,
  state,
  colour: "orange",
  customColour: null,
  avatarUrl: null,
  birthday: null,
});

const members: readonly Member[] = [
  member(ANNA, "Anna"),
  member(BEN, "Ben"),
  member(GONE, "Cleo", "removed"),
];

/** Anna's note, shared with the family, at version 3. */
const note = (overrides: Partial<Note> = {}): Note => ({
  id: NOTE_ID,
  ownerId: ANNA,
  title: "Holidays",
  text: "Book the train",
  shared: true,
  createdAt: AT,
  updatedAt: AT,
  updatedBy: ANNA,
  colour: null,
  folderId: null,
  pinned: false,
  archived: false,
  version: 3,
  ...overrides,
});

/** The note's history, newest first: Anna's restore of version 1, Cleo's save, then Ben's. */
const versions: readonly NoteVersionEntry[] = [
  {
    id: VERSION_IDS[2],
    number: 3,
    kind: "restore",
    restoredFromNumber: 1,
    savedBy: ANNA,
    savedAt: AT,
    title: "Holidays",
  },
  {
    id: VERSION_IDS[1],
    number: 2,
    kind: "save",
    restoredFromNumber: null,
    savedBy: GONE,
    savedAt: AT,
    title: "",
  },
  {
    id: VERSION_IDS[0],
    number: 1,
    kind: "save",
    restoredFromNumber: null,
    savedBy: BEN,
    savedAt: AT,
    title: "Trip",
  },
];

/** Ben's first version: its text in Markdown, and a checklist with an indented, ticked item. */
const firstVersion: NoteVersionDetails = {
  ...versions[2]!,
  text: "Take the **ferry**",
  checklistItems: [
    { id: ITEM_IDS[0], text: "Tickets", indent: 0, position: 0, ticked: false },
    { id: ITEM_IDS[1], text: "Passports", indent: 1, position: 1, ticked: true },
  ],
};

/** The server's answers the note's screen needs, with the member's permission on the module. */
function platform(permission: Permission = "edit"): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "notes", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/notes/folders": () => ({ folders: [] }),
    [`GET ${NOTE}/checklist-items`]: () => ({ items: [] }),
    [`GET ${VERSIONS}`]: () => ({ versions }),
    [`GET ${VERSIONS}/${VERSION_IDS[0]}`]: () => firstVersion,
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

/** Plays a screen as wide as a laptop's, where the chosen version shows beside the list. */
function onAWideScreen() {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    Object.assign(matchMedia(query), {
      matches: query === "(min-width: 768px)" || query === "(min-width: 1024px)",
    }),
  );
}

/** Opens the note's history from the note, once the note is shown. */
async function openHistory(user: ReturnType<typeof renderApp>["user"]) {
  await screen.findByRole("heading", { level: 1, name: "Holidays" });
  await user.click(screen.getByRole("link", { name: "History" }));
  return screen.findByRole("heading", { level: 1, name: "History" });
}

/** The version list's entries, once loaded. */
async function entries() {
  const list = await screen.findByRole("list", { name: "Versions" });
  return within(list).getAllByRole("link");
}

describe("a note's history", () => {
  it("lists the versions newest first, the newest current, with who saved each", async () => {
    stubApi({ ...platform(), [`GET ${NOTE}`]: () => note() });
    const { user, router } = renderApp(`/notes/${NOTE_ID}`, surfaces);

    await openHistory(user);
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}/history`);
    expect(
      screen.getByText(
        "The last 20 versions. Restoring one adds a new version, so nothing is lost.",
      ),
    ).toBeVisible();
    const shown = await entries();
    expect(shown).toHaveLength(3);

    expect(shown[0]).toHaveTextContent(/^Version 3Current/);
    expect(within(shown[0]!).getByText("Restored version 1")).toBeVisible();
    expect(within(shown[0]!).getByText(/^Saved by Anna, /)).toBeVisible();

    expect(shown[1]).toHaveTextContent(/^Version 2Untitled/);
    expect(within(shown[1]!).queryByText("Current")).toBeNull();
    expect(within(shown[1]!).queryByText(/^Restored version/)).toBeNull();
    expect(within(shown[1]!).getByText(/^Saved by Cleo \(removed\), /)).toBeVisible();

    expect(shown[2]).toHaveTextContent(/^Version 1Trip/);
    expect(within(shown[2]!).getByText(/^Saved by Ben, /)).toBeVisible();

    // On a phone the list is the page; no version shows beside it.
    expect(screen.queryByRole("heading", { name: "Trip" })).toBeNull();
    await user.click(screen.getByRole("link", { name: "Holidays" }));
    expect(await screen.findByRole("textbox", { name: "Title" })).toHaveValue("Holidays");
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}`);
  });

  it("shows a version's title, text and checklist, read-only, as a page of its own on a phone", async () => {
    stubApi({ ...platform(), [`GET ${NOTE}`]: () => note() });
    const { user, router } = renderApp(`/notes/${NOTE_ID}/history`, surfaces);
    await user.click((await entries())[2]!);

    expect(await screen.findByRole("heading", { level: 2, name: "Trip" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}/history/${VERSION_IDS[0]}`);
    expect(screen.getByRole("heading", { level: 1, name: "Version 1" })).toBeVisible();
    expect(screen.getByText(/^Saved by Ben, /)).toBeVisible();
    expect(screen.getByText("ferry").tagName).toBe("STRONG");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("list", { name: "Versions" })).toBeNull();
    expect(screen.getByText("The note is at version 3 now.")).toBeVisible();

    const checklist = screen.getByRole("list", { name: "Checklist" });
    const tickets = within(checklist).getByRole("checkbox", { name: "Tickets" });
    expect(tickets).not.toBeChecked();
    expect(tickets).toBeDisabled();
    expect(tickets.closest("li")).not.toHaveClass("pl-8");
    const passports = within(checklist).getByRole("checkbox", { name: "Passports" });
    expect(passports).toBeChecked();
    expect(passports).toBeDisabled();
    expect(passports.closest("li")).toHaveClass("pl-8");

    await user.click(screen.getByRole("link", { name: "History" }));
    expect(await entries()).toHaveLength(3);
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}/history`);
  });

  it("shows the chosen version beside the list on a wide screen, the newest until one is chosen", async () => {
    onAWideScreen();
    stubApi({
      ...platform(),
      [`GET ${NOTE}`]: () => note(),
      [`GET ${VERSIONS}/${VERSION_IDS[2]}`]: () => ({
        ...versions[0]!,
        text: "Book the train",
        checklistItems: [],
      }),
    });
    const { user } = renderApp(`/notes/${NOTE_ID}/history`, surfaces);

    const newest = await screen.findByRole("region", { name: /^Version 3\s*Current$/ });
    expect(within(newest).getByRole("heading", { level: 4, name: "Holidays" })).toBeVisible();
    expect(within(newest).getByText("This is the note as it is now.")).toBeVisible();
    expect(within(newest).queryByRole("button", { name: "Restore this version" })).toBeNull();

    await user.click((await entries())[2]!);
    const first = await screen.findByRole("region", { name: "Version 1" });
    expect(within(first).getByRole("heading", { level: 4, name: "Trip" })).toBeVisible();
    expect(within(first).getByRole("button", { name: "Restore this version" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
    expect((await entries())[2]).toHaveAttribute("aria-current", "page");
    expect((await entries())[0]).not.toHaveAttribute("aria-current");
  });

  it("offers no restore of the current version", async () => {
    stubApi({
      ...platform(),
      [`GET ${NOTE}`]: () => note(),
      [`GET ${VERSIONS}/${VERSION_IDS[2]}`]: () => ({
        ...versions[0]!,
        text: "Book the train",
        checklistItems: [],
      }),
    });
    const { user } = renderApp(`/notes/${NOTE_ID}/history`, surfaces);
    await user.click((await entries())[0]!);

    expect(await screen.findByRole("heading", { level: 2, name: "Holidays" })).toBeVisible();
    expect(screen.getByText("Current")).toBeVisible();
    expect(screen.getByText("This is the note as it is now.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Restore this version" })).toBeNull();
  });

  it("says when a version is no longer in the history", async () => {
    stubApi({
      ...platform(),
      [`GET ${NOTE}`]: () => note(),
      [`GET ${VERSIONS}/${VERSION_IDS[0]}`]: () => problem("/problems/not-found", 404),
    });
    renderApp(`/notes/${NOTE_ID}/history/${VERSION_IDS[0]}`, surfaces);

    expect(await screen.findByText("This version is no longer in the history.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Restore this version" })).toBeNull();
  });

  it("offers no restore to a member who may only view", async () => {
    stubApi({ ...platform("view"), [`GET ${NOTE}`]: () => note() });
    const { user } = renderApp(`/notes/${NOTE_ID}`, surfaces);
    await openHistory(user);
    await user.click((await entries())[2]!);

    expect(await screen.findByRole("heading", { level: 2, name: "Trip" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Restore this version" })).toBeNull();
  });

  it("refetches as the note is saved, and gives way as the note is deleted", async () => {
    let shown: readonly NoteVersionEntry[] = versions;
    stubApi({
      ...platform(),
      [`GET ${NOTE}`]: () => note({ shared: true, ownerId: BEN }),
      [`GET ${VERSIONS}`]: () => ({ versions: shown }),
    });
    const live = liveServer();
    renderApp(`/notes/${NOTE_ID}/history`, surfaces, live.createClient);
    expect(await entries()).toHaveLength(3);

    shown = [
      { ...versions[0]!, id: ITEM_IDS[0], number: 4, kind: "save", restoredFromNumber: null },
      ...versions,
    ];
    live.send({
      type: noteSavedEvent.type,
      occurredAt: AT,
      sequence: 5,
      noteId: NOTE_ID,
      savedBy: BEN,
      version: 4,
    });
    await waitFor(async () => {
      expect(await entries()).toHaveLength(4);
    });
    expect((await entries())[0]).toHaveTextContent(/^Version 4Current/);

    live.send({ type: noteDeletedEvent.type, occurredAt: AT, sequence: 6, noteId: NOTE_ID });
    expect(await screen.findByRole("heading", { name: "This note was deleted." })).toBeVisible();
    expect(screen.queryByRole("list", { name: "Versions" })).toBeNull();
  });
});

/** Anna's note at version 3, whose version 1 the server restores as version 4. */
function restorable(answer?: () => Response) {
  let current = note();
  let items: ChecklistItem[] = [];
  const calls = stubApi({
    ...platform(),
    [`GET ${NOTE}`]: () => current,
    [`GET ${NOTE}/checklist-items`]: () => ({ items }),
    [`POST ${VERSIONS}/${VERSION_IDS[0]}/restore`]: () => {
      if (answer !== undefined) return answer();
      current = note({ title: "Trip", text: "Take the ferry", version: 4 });
      items = [
        {
          id: ITEM_IDS[0],
          noteId: NOTE_ID,
          text: "Tickets",
          indent: 0,
          position: 0,
          tickedBy: null,
          tickedAt: null,
          addedBy: BEN,
          addedAt: AT,
          updatedBy: ANNA,
          updatedAt: AT,
        },
      ];
      return current;
    },
  });
  return calls;
}

/** Asks to restore the first version, open on its page; answers the confirmation. */
async function confirmRestore(user: ReturnType<typeof renderApp>["user"]) {
  await user.click(await screen.findByRole("button", { name: "Restore this version" }));
  return screen.findByRole("dialog", { name: "Restore this version?" });
}

describe("restoring a version", () => {
  it("asks first, and does nothing when cancelled", async () => {
    const calls = restorable();
    const { user, router } = renderApp(`/notes/${NOTE_ID}/history/${VERSION_IDS[0]}`, surfaces);
    const confirm = await confirmRestore(user);

    expect(confirm).toHaveAccessibleDescription(
      "The current one stays in the history. Unsaved changes are lost.",
    );
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog", { name: "Restore this version?" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Version 1" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}/history/${VERSION_IDS[0]}`);
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("restores once confirmed and opens the note, the member's changes left behind", async () => {
    const calls = restorable();
    const live = liveServer();
    const { user, queryClient, router } = renderApp(
      `/notes/${NOTE_ID}`,
      surfaces,
      live.createClient,
    );
    const title = await screen.findByRole("textbox", { name: "Title" });
    await user.clear(title);
    await user.type(title, "Summer");

    // The history is another page, so the changes are left first.
    await user.click(screen.getByRole("link", { name: "History" }));
    const leave = await screen.findByRole("dialog", { name: "Leave without saving?" });
    await user.click(within(leave).getByRole("button", { name: "Discard the changes" }));
    await user.click((await entries())[2]!);
    const confirm = await confirmRestore(user);
    await user.click(within(confirm).getByRole("button", { name: "Restore" }));

    expect(await screen.findByText("Version restored")).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Restore this version?" })).toBeNull();
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual([
      `${VERSIONS}/${VERSION_IDS[0]}/restore`,
    ]);
    expect(await screen.findByRole("heading", { level: 1, name: "Trip" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/notes/${NOTE_ID}`);
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Trip");
    expect(screen.getByRole("textbox", { name: "Text" })).toHaveTextContent("Take the ferry");
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect(queryClient.getQueryData<Note>(noteQueryKey(NOTE_ID))?.version).toBe(4);
    expect(await screen.findByRole("checkbox", { name: "Tickets" })).toBeVisible();

    // The restore's own save, heard after: no banner, and the note stays as restored.
    live.send({
      type: noteSavedEvent.type,
      occurredAt: AT,
      sequence: 5,
      noteId: NOTE_ID,
      savedBy: ANNA,
      version: 4,
    });
    expect(screen.queryByText("Saved by Anna")).toBeNull();
    expect(screen.queryByText(/saved this note/)).toBeNull();
  });

  it("says when the version was dropped meanwhile", async () => {
    const calls = restorable(() => problem("/problems/not-found", 404));
    const { user } = renderApp(`/notes/${NOTE_ID}/history/${VERSION_IDS[0]}`, surfaces);
    await screen.findByRole("heading", { level: 2, name: "Trip" });
    const confirm = await confirmRestore(user);
    const loads = calls.filter((call) => call.path === VERSIONS).length;
    await user.click(within(confirm).getByRole("button", { name: "Restore" }));

    expect(
      await within(confirm).findByText("This version is no longer in the history."),
    ).toBeVisible();
    expect(within(confirm).getByRole("button", { name: "Restore" })).toBeDisabled();
    expect(screen.queryByText("Version restored")).toBeNull();
    await waitFor(() => {
      expect(calls.filter((call) => call.path === VERSIONS).length).toBeGreaterThan(loads);
    });
  });
});
