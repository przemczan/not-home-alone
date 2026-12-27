import {
  addReminderSchema,
  CATEGORY_KEYS,
  moduleSwitchedEvent,
  problemTypes,
  type CalendarEvent,
  type ChatConversation,
  type ChatMessage,
  type LiveEvent,
  type Member,
  type Note,
  type NoteSummary,
  type Permission,
  type ShoppingList,
  type Task,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { surfaces } from "./surfaces.ts";
import { whenText } from "./surfaces/calendar/event-parts.tsx";
import {
  problem,
  renderApp,
  signedInAs,
  stubApi,
  type ApiCall,
  type ApiRoutes,
} from "./test-app.tsx";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GONE = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const GENERAL_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const ROOM_ID = "4fad8152-6071-4f90-a132-4d5e6f708192";
const BEN_DM_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const CLEO_DM_ID = "61cfa374-8293-4b12-8354-6f708192a3b4";
const LIST_ID = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const NOTE_ID = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
const TASK_ID = "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7";
const EVENT_ID = "a503e7b8-c6d7-4f56-8798-a3b4c5d6e7f8";
const SERIES_ID = "b614f8c9-d7e8-4067-98a9-b4c5d6e7f809";
const MESSAGE_ID = "c725a9da-e8f9-4178-a9ba-c5d6e7f8091a";
const AT = "2026-12-12T10:00:00.000Z";
const WARSAW = "Europe/Warsaw";
const CONVERSATIONS = "/api/v1/chat/conversations";

const members: readonly Member[] = [
  {
    id: ANNA,
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    state: "active",
    colour: "orange",
    customColour: null,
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
    customColour: null,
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
    customColour: null,
    avatarUrl: null,
    birthday: null,
  },
];

const nothing = { post: false, rename: false, delete: false, addMembers: false, leave: false };

const conversation = (overrides: Partial<ChatConversation> = {}): ChatConversation => ({
  id: GENERAL_ID,
  kind: "general",
  name: null,
  createdBy: null,
  createdAt: AT,
  lastMessageAt: null,
  lastMessage: null,
  memberIds: [],
  closed: false,
  pinnedCount: 0,
  unreadCount: 0,
  lastReadMessageId: null,
  firstUnreadMessageId: null,
  can: { ...nothing, post: true },
  ...overrides,
});

const general = () => conversation();
const holidays = () =>
  conversation({ id: ROOM_ID, kind: "family-room", name: "Holidays", createdBy: ANNA });
const bensDirect = () =>
  conversation({ id: BEN_DM_ID, kind: "direct", createdBy: BEN, memberIds: [BEN, ANNA] });
/** Cleo was removed, so nobody may post in her direct messages any more. */
const cleosDirect = () =>
  conversation({
    id: CLEO_DM_ID,
    kind: "direct",
    createdBy: ANNA,
    memberIds: [ANNA, GONE],
    closed: true,
    can: nothing,
  });

const posted = (conversationId: string): ChatMessage => ({
  id: MESSAGE_ID,
  conversationId,
  authorId: ANNA,
  text: "",
  files: [],
  link: null,
  createdAt: AT,
  editedAt: null,
  deletedAt: null,
  replyTo: null,
  mentionIds: [],
  reactions: [],
  pinned: null,
  poll: null,
  can: { edit: false, delete: true, reply: false, react: false, pin: false },
});

const shoppingList = (overrides: Partial<ShoppingList> = {}): ShoppingList => ({
  id: LIST_ID,
  name: "Groceries",
  ownerId: ANNA,
  createdAt: AT,
  openItemCount: 0,
  boughtItemCount: 0,
  private: false,
  archivedAt: null,
  pinned: false,
  ...overrides,
});

/** Ben's note, shared with the family unless told otherwise. */
const note = (overrides: Partial<Note> = {}): Note => ({
  id: NOTE_ID,
  ownerId: BEN,
  title: "Pasta night",
  text: "Buy basil",
  shared: true,
  createdAt: AT,
  updatedAt: AT,
  updatedBy: BEN,
  colour: null,
  folderId: null,
  pinned: false,
  archived: false,
  version: 1,
  ...overrides,
});

function summary({ text, ...rest }: Note): NoteSummary {
  return { ...rest, preview: text, checklistCount: 0, checklistTickedCount: 0 };
}

const task = (overrides: Partial<Task> = {}): Task => ({
  id: TASK_ID,
  title: "Feed the cat",
  description: "",
  category: "pet-care",
  priority: "medium",
  assigneeId: BEN,
  private: false,
  ownerId: ANNA,
  dueDate: null,
  dueTime: null,
  points: 0,
  status: "open",
  doneBy: null,
  doneAt: null,
  pointsMemberId: null,
  pointsAdded: 0,
  approvedBy: null,
  approvedAt: null,
  sentBack: null,
  createdAt: AT,
  checklist: [],
  repeat: null,
  seriesId: null,
  ...overrides,
});

/** A dentist's appointment on Tuesday 15 December 2026, 10:00–11:00 in Warsaw. */
const event = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: EVENT_ID,
  occurrence: null,
  title: "Dentist",
  description: "",
  place: "",
  placeLink: null,
  category: "appointment",
  private: false,
  ownerId: ANNA,
  participants: [],
  allDay: false,
  start: "2026-12-15T10:00",
  end: "2026-12-15T11:00",
  timeZone: WARSAW,
  startsAt: "2026-12-15T09:00:00.000Z",
  endsAt: "2026-12-15T10:00:00.000Z",
  repeat: null,
  changed: false,
  birthYear: null,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

/** Swimming every Thursday at 17:00 in Warsaw, at its occurrence on 17 December. */
const swimming = (): CalendarEvent =>
  event({
    id: SERIES_ID,
    occurrence: "2026-12-17T17:00",
    title: "Swimming",
    category: "sport",
    start: "2026-12-17T17:00",
    end: "2026-12-17T18:00",
    startsAt: "2026-12-17T16:00:00.000Z",
    endsAt: "2026-12-17T17:00:00.000Z",
    repeat: { unit: "week", interval: 1, weekdays: [4], ends: { kind: "never" } },
  });

/** A module on, with edit. */
const module = (key: string, requires: readonly string[] = []) => ({
  key,
  on: true,
  requires,
  permission: "edit",
});

interface Chat {
  /** Whether chat is on; the modules answer reads it at each fetch. */
  on: boolean;
  permission: Permission;
}

/**
 * The server's answers the four modules' screens and chat need: every module on with edit, chat
 * as `chat` says at each fetch, the conversations given, and the shown items.
 */
function platform(
  chat: Chat = { on: true, permission: "edit" },
  conversations: () => readonly ChatConversation[] = () => [general()],
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [
        module("shopping-list"),
        module("calendar"),
        { key: "chat", on: chat.on, requires: [], permission: chat.permission },
        module("tasks"),
        module("rewards", ["tasks"]),
        module("notes"),
      ],
    }),
    "GET /api/v1/members": () => ({ members }),
    [`GET ${CONVERSATIONS}`]: () => ({ conversations: conversations() }),
    "GET /api/v1/shopping-list/category-order": () => ({ categories: [...CATEGORY_KEYS] }),
    [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({ list: shoppingList(), items: [] }),
    "GET /api/v1/notes/folders": () => ({ folders: [] }),
    [`GET /api/v1/notes/notes/${NOTE_ID}`]: () => note(),
    [`GET /api/v1/notes/notes/${NOTE_ID}/checklist-items`]: () => ({ items: [] }),
    "GET /api/v1/notes/notes": () => ({ notes: [summary(note())] }),
    [`GET /api/v1/tasks/${TASK_ID}`]: () => task(),
    [`GET /api/v1/tasks/${TASK_ID}/comments`]: () => ({ comments: [] }),
    "GET /api/v1/tasks/assignees": () => ({ assignees: [] }),
    [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event(),
    [`GET /api/v1/calendar/events/${SERIES_ID}`]: () => swimming(),
    "GET /api/v1/calendar/participants": () => ({ participants: [] }),
  };
}

/** The server taking a post in any conversation, answering the message it made. */
function postsAnswered(): ApiRoutes {
  return Object.fromEntries(
    [GENERAL_ID, ROOM_ID, BEN_DM_ID].map((id) => [
      `POST ${CONVERSATIONS}/${id}/messages`,
      () => Response.json(posted(id), { status: 201 }),
    ]),
  );
}

/** The messages posted. */
const posts = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.method === "POST" && call.path.endsWith("/messages"));

/** A live-updates client through which the test plays the server. */
function liveServer() {
  let callbacks: LiveUpdatesCallbacks | undefined;
  const createClient: LiveUpdatesClientFactory = (given) => {
    callbacks = given;
    return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
  };
  function send(live: LiveEvent): void {
    if (callbacks === undefined) throw new Error("No client was made.");
    const { onEvent } = callbacks;
    act(() => {
      onEvent(live);
    });
  }
  return { createClient, send };
}

const chatSwitched = (on: boolean): LiveEvent => ({
  type: moduleSwitchedEvent.type,
  occurredAt: AT,
  sequence: 4,
  moduleKey: "chat",
  on,
});

type User = ReturnType<typeof renderApp>["user"];

/** Where each item's ⋯ menu is, by the name of its button. */
const pages = {
  "a shared list": { path: `/shopping-list/${LIST_ID}`, menu: "List actions" },
  "a shared note's page": { path: `/notes/${NOTE_ID}`, menu: "Note actions" },
  "a shared note's card": { path: "/notes", menu: "Note actions" },
  "a task": { path: `/tasks/${TASK_ID}`, menu: "More for this task" },
  "an event": { path: `/calendar/events/${EVENT_ID}`, menu: "More actions" },
} as const;

/** The names of the menu's items, the menu opened from its button. */
async function menuItemNames(user: User, menu: string): Promise<string[]> {
  await user.click(await screen.findByRole("button", { name: menu }));
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
}

/** The names of a group's radios, each its label's text, in order. */
const radioNames = (group: HTMLElement) =>
  within(group)
    .getAllByRole("radio")
    .map((radio) => radio.closest("label")?.textContent);

/** Opens Send to chat from the shared list's menu. */
async function openFromList(user: User): Promise<HTMLElement> {
  await user.click(await screen.findByRole("button", { name: "List actions" }));
  await user.click(screen.getByRole("menuitem", { name: "Send to chat" }));
  return screen.findByRole("dialog", { name: "Send to chat" });
}

describe("the Send to chat action", () => {
  it.each(Object.entries(pages))("is offered on %s", async (_, { path, menu }) => {
    stubApi(platform());
    const { user } = renderApp(path, surfaces);

    expect(await menuItemNames(user, menu)).toContain("Send to chat");
  });

  it.each([
    {
      item: "a private list",
      routes: {
        [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
          list: shoppingList({ private: true }),
          items: [],
        }),
      },
      path: pages["a shared list"].path,
      menu: "List actions",
    },
    {
      item: "a private note",
      routes: {
        [`GET /api/v1/notes/notes/${NOTE_ID}`]: () =>
          note({ ownerId: ANNA, updatedBy: ANNA, shared: false }),
      },
      path: pages["a shared note's page"].path,
      menu: "Note actions",
    },
    {
      item: "a private task",
      routes: { [`GET /api/v1/tasks/${TASK_ID}`]: () => task({ private: true }) },
      path: pages["a task"].path,
      menu: "More for this task",
    },
  ])("isn't offered on $item", async ({ routes, path, menu }) => {
    stubApi({ ...platform(), ...routes });
    const { user } = renderApp(path, surfaces);

    expect(await menuItemNames(user, menu)).not.toContain("Send to chat");
  });

  it("isn't offered on a private event, whose page then has no More actions", async () => {
    stubApi({
      ...platform(),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event({ private: true }),
    });
    renderApp(pages["an event"].path, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Dentist" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  });

  it.each([
    { state: "chat switched off", chat: { on: false, permission: "edit" } },
    { state: "chat's permission view", chat: { on: true, permission: "view" } },
    { state: "chat's permission none", chat: { on: true, permission: "none" } },
  ] as const)("isn't offered with $state", async ({ chat }) => {
    stubApi(platform({ ...chat }));
    const { user } = renderApp(pages["a shared list"].path, surfaces);

    expect(await menuItemNames(user, "List actions")).not.toContain("Send to chat");
  });

  it("is disabled offline, saying it needs a connection", async () => {
    stubApi(platform());
    const { user } = renderApp(pages["a shared list"].path, surfaces);
    expect(await screen.findByRole("heading", { level: 1, name: "Groceries" })).toBeVisible();

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      onlineManager.setOnline(false);
    });
    await user.click(screen.getByRole("button", { name: "List actions" }));
    expect(
      screen.getByRole("menuitem", { name: "Send to chat Needs a connection" }),
    ).toHaveAttribute("aria-disabled", "true");

    act(() => {
      onlineManager.setOnline(true);
    });
  });
});

describe("the Remind me at a place action", () => {
  const HOME_ID = "d836bae0-f90a-4289-8acb-d6e7f8091a2b";
  const REMINDERS = "/api/v1/location/reminders";
  const privateList = {
    [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
      list: shoppingList({ private: true }),
      items: [],
    }),
  };
  const withLocation = (): ApiRoutes => ({
    ...platform(),
    "GET /api/v1/modules": () => ({
      modules: ["shopping-list", "calendar", "tasks", "notes", "chat", "location"].map((key) =>
        module(key),
      ),
    }),
    "GET /api/v1/location/members": () => ({ members: [] }),
    "GET /api/v1/location/places": () => ({
      places: [
        {
          id: HOME_ID,
          name: "Home",
          icon: "home",
          latitude: 52.2,
          longitude: 21,
          radiusM: 150,
          createdBy: ANNA,
        },
      ],
    }),
    [`GET ${REMINDERS}`]: () => ({ reminders: [], ownLocation: { on: true, blockedBy: null } }),
  });

  it.each(Object.entries(pages))("is offered on %s", async (_, { path, menu }) => {
    stubApi(withLocation());
    const { user } = renderApp(path, surfaces);
    expect(await menuItemNames(user, menu)).toContain("Remind me at a place");
  });

  it("is the only action on a private event", async () => {
    stubApi({
      ...withLocation(),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event({ private: true }),
    });
    const { user } = renderApp(pages["an event"].path, surfaces);
    expect(await menuItemNames(user, "More actions")).toEqual(["Remind me at a place"]);
  });

  it("tells a viewer nobody shares with that there is no one to choose", async () => {
    stubApi({
      ...withLocation(),
      "GET /api/v1/modules": () => ({
        modules: [module("shopping-list"), { ...module("location"), permission: "view" }],
      }),
    });
    const { user } = renderApp(pages["a shared list"].path, surfaces);
    await menuItemNames(user, "List actions");
    await user.click(screen.getByRole("menuitem", { name: "Remind me at a place" }));
    const dialog = within(await screen.findByRole("dialog", { name: "New reminder" }));
    expect(await dialog.findByText("Nobody shares with you yet")).toBeVisible();
  });

  it("isn't offered on a private note, whose link never opens", async () => {
    stubApi({
      ...withLocation(),
      [`GET /api/v1/notes/notes/${NOTE_ID}`]: () =>
        note({ ownerId: ANNA, updatedBy: ANNA, shared: false }),
    });
    const { user } = renderApp(pages["a shared note's page"].path, surfaces);
    expect(await menuItemNames(user, "Note actions")).not.toContain("Remind me at a place");
  });

  it("sets a reminder with a private list's name and link", async () => {
    const calls = stubApi({
      ...withLocation(),
      ...privateList,
      [`POST ${REMINDERS}`]: (call) =>
        Response.json(
          {
            ...addReminderSchema.parse(call.body),
            id: EVENT_ID,
            link: null,
            group: "set",
            setAt: AT,
            lastCameAt: null,
            notWorking: null,
          },
          { status: 201 },
        ),
    });
    const { user } = renderApp(pages["a shared list"].path, surfaces);
    expect(await menuItemNames(user, "List actions")).not.toContain("Send to chat");
    await user.click(screen.getByRole("menuitem", { name: "Remind me at a place" }));

    const dialog = within(await screen.findByRole("dialog", { name: "New reminder" }));
    expect(dialog.getByRole("textbox", { name: "Reminder" })).toHaveValue("Groceries");
    await user.click(await dialog.findByRole("combobox", { name: "Where" }));
    await user.click(await screen.findByRole("option", { name: "Home" }));
    await user.click(dialog.getByRole("button", { name: "Set the reminder" }));

    expect(await screen.findByText("Reminder set")).toBeVisible();
    expect(calls.find((call) => call.path === REMINDERS && call.method === "POST")?.body).toEqual({
      text: "Groceries",
      memberId: ANNA,
      when: "arrive",
      place: { kind: "place", placeId: HOME_ID },
      repeat: "once",
      link: { module: "shopping-list", itemId: LIST_ID },
    });
  });
});

describe("the Send to chat dialog", () => {
  it("lists only the conversations the member may post in, rooms then people, General chosen", async () => {
    stubApi(platform(undefined, () => [bensDirect(), cleosDirect(), holidays(), general()]));
    const { user } = renderApp(pages["a shared list"].path, surfaces);

    const dialog = await openFromList(user);
    expect(within(dialog).getByText("Groceries")).toBeVisible();
    const rooms = within(dialog).getByRole("radiogroup", { name: "Rooms" });
    expect(radioNames(rooms)).toEqual(["General", "Holidays"]);
    const people = within(dialog).getByRole("radiogroup", { name: "People" });
    expect(radioNames(people)).toEqual(["Ben"]);
    expect(within(dialog).queryByText("Cleo")).toBeNull();
    expect(within(dialog).getByRole("radio", { name: "General" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(dialog).getByRole("textbox", { name: "Message (optional)" })).toHaveValue("");
  });

  it("sends the link alone while the message is empty, then says so with a toast that opens the chat", async () => {
    const calls = stubApi({
      ...platform(),
      ...postsAnswered(),
      [`GET ${CONVERSATIONS}/${GENERAL_ID}`]: () => general(),
      [`GET ${CONVERSATIONS}/${GENERAL_ID}/messages`]: () => ({ messages: [], nextCursor: null }),
    });
    const { user, router } = renderApp(pages["a shared list"].path, surfaces);

    const dialog = await openFromList(user);
    await user.click(within(dialog).getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Send to chat" })).toBeNull();
    });
    expect(posts(calls).map((call) => [call.path, call.body])).toEqual([
      [
        `${CONVERSATIONS}/${GENERAL_ID}/messages`,
        { link: { module: "shopping-list", itemId: LIST_ID } },
      ],
    ]);
    expect(await screen.findByText("Sent to General")).toBeVisible();
    expect(router.state.location.pathname).toBe(`/shopping-list/${LIST_ID}`);

    await user.click(screen.getByRole("button", { name: "Open chat" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/chat/${GENERAL_ID}`);
    });
  });

  it("sends the trimmed message with the link to the conversation picked", async () => {
    const calls = stubApi({
      ...platform(undefined, () => [general(), bensDirect()]),
      ...postsAnswered(),
    });
    const { user } = renderApp(pages["a task"].path, surfaces);

    await user.click(await screen.findByRole("button", { name: "More for this task" }));
    await user.click(screen.getByRole("menuitem", { name: "Send to chat" }));
    const dialog = await screen.findByRole("dialog", { name: "Send to chat" });
    await user.click(within(dialog).getByRole("radio", { name: "Ben" }));
    await user.type(
      within(dialog).getByRole("textbox", { name: "Message (optional)" }),
      "  Your turn  ",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Sent to Ben")).toBeVisible();
    expect(posts(calls).map((call) => [call.path, call.body])).toEqual([
      [
        `${CONVERSATIONS}/${BEN_DM_ID}/messages`,
        { text: "Your turn", link: { module: "tasks", itemId: TASK_ID } },
      ],
    ]);
  });

  it.each([
    {
      answer: "the link is no longer available",
      refusal: () =>
        problem(problemTypes.validationFailed, 422, { reasons: ["link-not-available"] }),
      words: "This can't be sent: it is no longer available to link to.",
    },
    {
      answer: "the conversation is closed",
      refusal: () => problem(problemTypes.conversationClosed, 409),
      words: "This conversation takes no new messages now. Pick another.",
    },
    {
      answer: "chat is switched off",
      refusal: () => problem(problemTypes.moduleSwitchedOff, 404),
      words: "Chat was switched off, so this can't be sent.",
    },
    {
      answer: "the member's permission on chat is too low",
      refusal: () => problem(problemTypes.modulePermissionTooLow, 403),
      words: "You can no longer post in chat, so this can't be sent.",
    },
  ])("says so when $answer, and sends nothing more", async ({ refusal, words }) => {
    const calls = stubApi({
      ...platform(),
      [`POST ${CONVERSATIONS}/${GENERAL_ID}/messages`]: refusal,
    });
    const { user } = renderApp(pages["a shared list"].path, surfaces);

    const dialog = await openFromList(user);
    await user.click(within(dialog).getByRole("button", { name: "Send" }));

    expect(await within(dialog).findByText(words)).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Send to chat" })).toBeVisible();
    expect(screen.queryByText("Sent to General")).toBeNull();
    expect(posts(calls)).toHaveLength(1);
  });

  it("says chat was switched off while it is open, and sends nothing; the menu then offers it no more, until chat is on again", async () => {
    const chat: Chat = { on: true, permission: "edit" };
    const calls = stubApi(platform(chat));
    const live = liveServer();
    const { user } = renderApp(pages["a shared list"].path, surfaces, live.createClient);

    const dialog = await openFromList(user);
    chat.on = false;
    live.send(chatSwitched(false));

    expect(
      await within(dialog).findByText("Chat was switched off, so this can't be sent."),
    ).toBeVisible();
    const send = within(dialog).getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();
    await user.click(send);
    expect(posts(calls)).toHaveLength(0);

    // Cancel says Close now, beside the dialog's own ×.
    const closes = within(dialog).getAllByRole("button", { name: "Close" });
    expect(closes).toHaveLength(2);
    await user.click(closes.at(-1)!);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Send to chat" })).toBeNull();
    });
    expect(await menuItemNames(user, "List actions")).not.toContain("Send to chat");
    await user.keyboard("{Escape}");

    chat.on = true;
    live.send(chatSwitched(true));
    await user.click(screen.getByRole("button", { name: "List actions" }));
    expect(await screen.findByRole("menuitem", { name: "Send to chat" })).toBeInTheDocument();
  });

  it("says the member can't post once their chat permission drops to view while it is open", async () => {
    const chat: Chat = { on: true, permission: "edit" };
    stubApi(platform(chat));
    const { user, queryClient } = renderApp(pages["a shared list"].path, surfaces);

    const dialog = await openFromList(user);
    chat.permission = "view";
    await act(() => queryClient.invalidateQueries({ queryKey: ["modules"] }));

    expect(
      await within(dialog).findByText("You can no longer post in chat, so this can't be sent."),
    ).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("starts a repeating event's message with the occurrence's date and time, and links its series", async () => {
    // The device is in the family's zone, so the event's page shows Warsaw's wall clock.
    // oxlint-disable-next-line typescript/unbound-method -- called below with the formatter as `this`.
    const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (
      this: Intl.DateTimeFormat,
    ) {
      return { ...resolvedOptions.call(this), timeZone: WARSAW };
    });
    const calls = stubApi({ ...platform(), ...postsAnswered() });
    const { user } = renderApp(`/calendar/events/${SERIES_ID}?at=2026-12-17T17:00`, surfaces);

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Send to chat" }));
    const dialog = await screen.findByRole("dialog", { name: "Send to chat" });
    const when = whenText(swimming(), WARSAW, "en");
    expect(when).toMatch(/17/);
    expect(within(dialog).getByRole("textbox", { name: "Message (optional)" })).toHaveValue(when);
    await user.click(within(dialog).getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Sent to General")).toBeVisible();
    expect(posts(calls).map((call) => call.body)).toEqual([
      { text: when, link: { module: "calendar", itemId: SERIES_ID } },
    ]);
  });

  it("leaves a single event's message empty", async () => {
    stubApi(platform());
    const { user } = renderApp(pages["an event"].path, surfaces);

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Send to chat" }));
    const dialog = await screen.findByRole("dialog", { name: "Send to chat" });
    expect(within(dialog).getByRole("textbox", { name: "Message (optional)" })).toHaveValue("");
  });
});
