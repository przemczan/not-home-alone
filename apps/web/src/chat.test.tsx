import {
  chatEvents,
  conversationChangedEvent,
  conversationHiddenEvent,
  conversationShownEvent,
  messageDeletedEvent,
  messageEditedEvent,
  messagePostedEvent,
  moduleSwitchedEvent,
  permissionsChangedEvent,
  pinsChangedEvent,
  reactionsChangedEvent,
  problemTypes,
  typingEvent,
  type ChatConversation,
  type ChatMessage,
  type LiveEvent,
  type Member,
  type Permission,
  type ResolvedLink,
} from "@nothomealone/contracts";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  conversationQueryKey,
  conversationsQueryKey,
  messagesQueryKey,
  messagesQueryPrefix,
  pinsQueryKey,
  pinsQueryPrefix,
  readPositionsQueryKey,
  unreadCountQueryKey,
} from "./api/chat.ts";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { SIDE_BAR_QUERY } from "./shell/side-bar-query.ts";
import { surfaces } from "./surfaces.ts";
import { chatSurface } from "./surfaces/chat/chat-surface.tsx";
import { LONG_PRESS_MS } from "./surfaces/chat/use-long-press.ts";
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
  vi.useRealTimers();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GONE = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const GENERAL_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const ROOM_ID = "4fad8152-6071-4f90-a132-4d5e6f708192";
const BEN_DM_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const CLEO_DM_ID = "61cfa374-8293-4b12-8354-6f708192a3b4";
const PRIVATE_ID = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const MESSAGE_IDS = [
  "83e1c596-a4b5-4d34-a576-8192a3b4c5d6",
  "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7",
  "a503e7b8-c6d7-4f56-8798-a3b4c5d6e7f8",
  "b614f8c9-d7e8-4067-98a9-b4c5d6e7f809",
] as const;
const AT = "2026-12-12T10:00:00.000Z";
const CHAT = "/api/v1/chat";
const CONVERSATIONS = `${CHAT}/conversations`;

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
const room = (overrides: Partial<ChatConversation> = {}) =>
  conversation({
    id: ROOM_ID,
    kind: "family-room",
    name: "Holidays",
    createdBy: ANNA,
    can: { ...nothing, post: true, rename: true, delete: true },
    ...overrides,
  });
const bensDirect = () =>
  conversation({ id: BEN_DM_ID, kind: "direct", createdBy: BEN, memberIds: [BEN, ANNA] });
const cleosDirect = () =>
  conversation({
    id: CLEO_DM_ID,
    kind: "direct",
    createdBy: ANNA,
    memberIds: [ANNA, GONE],
    closed: true,
    can: nothing,
  });
const privateRoom = () =>
  conversation({
    id: PRIVATE_ID,
    kind: "private-room",
    name: "Surprise",
    createdBy: BEN,
    memberIds: [BEN, ANNA],
    can: { ...nothing, post: true, leave: true },
  });

/** What the member may do with a message: only what is given. */
const allowed = (flags: Partial<ChatMessage["can"]> = {}): ChatMessage["can"] => ({
  edit: false,
  delete: false,
  reply: false,
  react: false,
  pin: false,
  ...flags,
});

const message = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id: MESSAGE_IDS[0],
  conversationId: GENERAL_ID,
  authorId: BEN,
  text: "Dinner at seven",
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
  can: allowed({ delete: true }),
  ...overrides,
});

/** A post's or an edit's body, as the server reads it. */
const textBody = z.strictObject({ text: z.string(), replyToId: z.uuid().optional() });

/** The messages posted, leaving out the typing the composer tells. */
const posts = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.method === "POST" && call.path.endsWith("/messages"));

/** The server's answers every screen needs, with the member's permission on the module. */
function platform(permission: Permission = "edit"): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "chat", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    [`GET ${CONVERSATIONS}`]: () => ({ conversations: [general()] }),
  };
}

/** A conversation and its one page of messages, given newest first as the server does. */
function opened(shown: ChatConversation, messages: () => readonly ChatMessage[] = () => []) {
  return {
    [`GET ${CONVERSATIONS}/${shown.id}`]: () => shown,
    [`GET ${CONVERSATIONS}/${shown.id}/messages`]: () => ({
      messages: messages(),
      nextCursor: null,
    }),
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

/** The messages shown, each a list item under its day's heading. */
async function messageItems(): Promise<HTMLElement[]> {
  const day = await screen.findByRole("region", { name: "Saturday, December 12, 2026" });
  return within(day).getAllByRole("listitem");
}

/** A message's row: the one element that carries its id, its highlight and its mention tint. */
function messageOf(item: HTMLElement): HTMLElement {
  const row = item.querySelector<HTMLElement>("[id^='chat-message-']");
  if (row === null) throw new Error("Expected a message row.");
  return row;
}

/**
 * What a message says: its quote, files, text (or Message deleted) in order, without the header
 * of name, time and pin, the reactions or the toolbar.
 */
function messageText(item: HTMLElement): string {
  const column = messageOf(item).children[1];
  if (column === undefined) throw new Error("Expected a message's content column.");
  return Array.from(column.children)
    .filter(
      (part) =>
        !part.classList.contains("items-baseline") &&
        !part.classList.contains("justify-end") &&
        !part.classList.contains("max-w-full"),
    )
    .map((part) => part.textContent)
    .join("");
}

async function threeMessageItems(): Promise<[HTMLElement, HTMLElement, HTMLElement]> {
  const [first, second, third, ...rest] = await messageItems();
  if (first === undefined || second === undefined || third === undefined || rest.length > 0) {
    throw new Error("Expected exactly three messages.");
  }
  return [first, second, third];
}

it("is the app's registered surface, after the calendar and before tasks", () => {
  expect(surfaces.map((surface) => surface.key)).toEqual([
    "shopping-list",
    "calendar",
    "chat",
    "tasks",
    "rewards",
    "notes",
    "location",
    "documents",
  ]);
  expect(surfaces).toContain(chatSurface);
  expect(chatSurface.navIcon).toBe("message-circle");
});

/** A screen from 768px, where the list sits beside the conversation and actions are menus. */
function wideScreen() {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    Object.assign(matchMedia(query), { matches: query === SIDE_BAR_QUERY }),
  );
}

/** A section of the list, Rooms or People, once the conversations are there. */
async function listSection(name: "Rooms" | "People"): Promise<HTMLElement> {
  const list = await screen.findByRole("navigation", { name: "Chat" });
  return within(list).findByRole("region", { name });
}

const hrefsIn = (section: HTMLElement) =>
  within(section)
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"));

describe("the conversation list", () => {
  it("lists General first, then the rooms by name, and the people by name, each with its unread count", async () => {
    stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}`]: () => ({
        conversations: [
          privateRoom(),
          room({ unreadCount: 3 }),
          general(),
          conversation({ ...bensDirect(), unreadCount: 1 }),
          cleosDirect(),
        ],
      }),
    });
    renderApp("/chat", surfaces);

    const rooms = await listSection("Rooms");
    expect(hrefsIn(rooms)).toEqual([
      `/chat/${GENERAL_ID}`,
      `/chat/${ROOM_ID}`,
      `/chat/${PRIVATE_ID}`,
    ]);
    const [shownGeneral, holidays, surprise] = within(rooms).getAllByRole("link");
    expect(shownGeneral).toHaveTextContent("General");
    expect(holidays).toHaveTextContent("Holidays");
    expect(within(holidays!).getByText("3 unread")).toBeInTheDocument();
    expect(surprise).toHaveTextContent("Surprise");
    expect(within(surprise!).queryByText(/unread/)).toBeNull();

    const people = await listSection("People");
    expect(hrefsIn(people)).toEqual([`/chat/${BEN_DM_ID}`, `/chat/${CLEO_DM_ID}`]);
    const [ben, cleo] = within(people).getAllByRole("link");
    expect(within(ben!).getByText("1 unread")).toBeInTheDocument();
    expect(within(cleo!).getByText("Removed")).toBeVisible();
    expect(screen.getByText("Pick a conversation")).toBeVisible();
  });

  it("marks the open conversation, and keeps the list while another one opens", async () => {
    stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}`]: () => ({ conversations: [general(), room()] }),
      ...opened(general()),
      ...opened(room()),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const rooms = await listSection("Rooms");
    const search = screen.getByRole("searchbox", { name: "Search rooms and people" });
    await user.type(search, "l");
    const [shownGeneral, holidays] = within(rooms).getAllByRole("link");
    expect(shownGeneral).toHaveAttribute("aria-current", "page");

    await user.click(holidays!);
    expect(await screen.findByRole("heading", { level: 2, name: "Holidays" })).toBeVisible();
    expect(holidays).toHaveAttribute("aria-current", "page");
    expect(shownGeneral).not.toHaveAttribute("aria-current");
    // The same list, search and all.
    expect(screen.getByRole("searchbox", { name: "Search rooms and people" })).toBe(search);
    expect(search).toHaveValue("l");
  });

  it("finds rooms and people by name, and says when nothing matches", async () => {
    stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}`]: () => ({ conversations: [general(), room(), bensDirect()] }),
    });
    const { user } = renderApp("/chat", surfaces);

    await listSection("Rooms");
    const search = screen.getByRole("searchbox", { name: "Search rooms and people" });
    await user.type(search, "HOL");
    expect(hrefsIn(await listSection("Rooms"))).toEqual([`/chat/${ROOM_ID}`]);
    expect(screen.queryByRole("region", { name: "People" })).toBeNull();

    await user.clear(search);
    await user.type(search, "zz");
    expect(screen.getByText("No rooms or people match “zz”.")).toBeVisible();
  });

  it("lists only the people a member who may only view has a direct message with, offering nothing new", async () => {
    stubApi({
      ...platform("view"),
      [`GET ${CONVERSATIONS}`]: () => ({ conversations: [general(), cleosDirect()] }),
    });
    renderApp("/chat", surfaces);

    const people = await listSection("People");
    expect(hrefsIn(people)).toEqual([`/chat/${CLEO_DM_ID}`]);
    expect(within(people).queryByText("Ben")).toBeNull();
    expect(screen.queryByRole("button", { name: "New room" })).toBeNull();
  });

  it("shows no People to a member who may only view and has no direct message", async () => {
    stubApi(platform("view"));
    renderApp("/chat", surfaces);

    expect(hrefsIn(await listSection("Rooms"))).toEqual([`/chat/${GENERAL_ID}`]);
    expect(screen.queryByRole("region", { name: "People" })).toBeNull();
  });
});

describe("a direct message from the list", () => {
  it("opens with one click on a person, made for the pair first, in place of the page it was opened from", async () => {
    const calls = stubApi({
      ...platform(),
      [`POST ${CHAT}/direct-messages`]: () => bensDirect(),
      ...opened(bensDirect()),
    });
    const { user, router } = renderApp("/chat", surfaces);

    const people = await listSection("People");
    await user.click(within(people).getByRole("button", { name: /Ben/ }));

    expect(await screen.findByRole("heading", { level: 2, name: "Ben" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/chat/${BEN_DM_ID}`);
    expect(calls.filter((call) => call.method === "POST")).toEqual([
      expect.objectContaining({ body: { memberId: BEN } }),
    ]);
    expect(screen.getByText("Say hi to Ben")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says when it can't be opened, naming the person", async () => {
    stubApi({
      ...platform(),
      [`POST ${CHAT}/direct-messages`]: () => problem("/problems/internal", 500),
    });
    const { user, router } = renderApp("/chat", surfaces);

    await user.click(within(await listSection("People")).getByRole("button", { name: /Ben/ }));

    expect(
      await screen.findByText("The direct message with Ben couldn't be opened. Try again."),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/chat");
  });

  it("opens from a room's Members", async () => {
    wideScreen();
    stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}`]: () => ({ conversations: [general(), privateRoom(), bensDirect()] }),
      ...opened(privateRoom()),
      ...opened(bensDirect()),
    });
    const { user, router } = renderApp(`/chat/${PRIVATE_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Conversation actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Members" }));
    const drawer = screen.getByRole("dialog", { name: "Members" });
    expect(within(drawer).queryByRole("button", { name: "Message Anna" })).toBeNull();
    await user.click(within(drawer).getByRole("button", { name: "Message Ben" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Ben" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/chat/${BEN_DM_ID}`);
  });

  it("opens from another active member's avatar by their message, never the member's own or a removed member's", async () => {
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ id: MESSAGE_IDS[2], authorId: GONE, text: "Bye" }),
        message({ id: MESSAGE_IDS[1], authorId: ANNA, text: "On my way" }),
        message(),
      ]),
      [`POST ${CHAT}/direct-messages`]: () => bensDirect(),
      ...opened(bensDirect()),
    });
    const { user, router } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [bens, own, removed] = await threeMessageItems();
    expect(within(own).queryByRole("button", { name: /^Message / })).toBeNull();
    expect(within(removed).queryByRole("button", { name: /^Message / })).toBeNull();
    await user.click(within(bens).getByRole("button", { name: "Message Ben" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Ben" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/chat/${BEN_DM_ID}`);
    expect(calls.filter((call) => call.method === "POST")).toEqual([
      expect.objectContaining({ path: `${CHAT}/direct-messages`, body: { memberId: BEN } }),
    ]);
  });

  it("offers nothing from the other member's avatar in the direct message with them", async () => {
    stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}`]: () => ({ conversations: [general(), bensDirect()] }),
      ...opened(bensDirect(), () => [message({ conversationId: BEN_DM_ID })]),
    });
    renderApp(`/chat/${BEN_DM_ID}`, surfaces);

    expect(await screen.findByText("Dinner at seven")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Message Ben" })).toBeNull();
  });
});

describe("a new room", () => {
  it("makes a room and opens it", async () => {
    let made: ChatConversation | undefined;
    const calls = stubApi({
      ...platform(),
      [`POST ${CHAT}/rooms`]: () => {
        made = room({ name: "Garden" });
        return Response.json(made, { status: 201 });
      },
      ...opened(room({ name: "Garden" })),
    });
    const { user, router } = renderApp("/chat", surfaces);

    await user.click(await screen.findByRole("button", { name: "New room" }));
    const dialog = screen.getByRole("dialog", { name: "New room" });
    const name = within(dialog).getByRole("textbox", { name: "Name" });
    expect(name).toHaveAttribute("maxLength", "80");

    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(within(dialog).getByText("Give the room a name.")).toBeVisible();

    await user.type(name, " Garden ");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Garden" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/chat/${ROOM_ID}`);
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ name: "Garden" });
    expect(made).toBeDefined();
  });

  it("makes a private room with the members picked, active ones but the member only", async () => {
    const calls = stubApi({
      ...platform(),
      [`POST ${CHAT}/private-rooms`]: () => Response.json(privateRoom(), { status: 201 }),
      ...opened(privateRoom()),
    });
    const { user, router } = renderApp("/chat", surfaces);

    await user.click(await screen.findByRole("button", { name: "New room" }));
    const dialog = screen.getByRole("dialog", { name: "New room" });
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await user.click(within(dialog).getByRole("switch", { name: "Private room" }));
    expect(
      within(dialog)
        .getAllByRole("checkbox")
        .map((box) => box.closest("label")?.textContent),
    ).toEqual(["Ben"]);

    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Surprise");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(within(dialog).getByText("Pick at least one member.")).toBeVisible();

    await user.click(within(dialog).getByRole("checkbox", { name: "Ben" }));
    await user.click(within(dialog).getByRole("button", { name: "Create" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Surprise" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/chat/${PRIVATE_ID}`);
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Surprise",
      memberIds: [BEN],
    });
  });
});

describe("a conversation", () => {
  it("shows every message as one row with its sender's avatar and name, the member's own name in Ember, edited and deleted ones marked", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({
          id: MESSAGE_IDS[2],
          authorId: ANNA,
          text: "On my way",
          editedAt: AT,
          can: allowed({ edit: true, delete: true }),
        }),
        message({
          id: MESSAGE_IDS[1],
          deletedAt: AT,
          text: "",
          can: allowed({ edit: false, delete: false }),
        }),
        message(),
      ]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 2, name: "General" })).toBeVisible();
    const items = await threeMessageItems();
    expect(items.map((item) => messageText(item))).toEqual([
      "Dinner at seven",
      "Message deleted",
      // The edited mark follows the text.
      "On my wayedited",
    ]);

    const [bens, deleted, own] = items;
    expect(within(bens).getByRole("img", { name: "Ben" })).toBeVisible();
    expect(within(bens).getByText("Ben").tagName).toBe("STRONG");
    expect(within(bens).getByText("Ben")).toHaveClass("text-foreground");
    // No bubble: everyone's text sits on the page, the member's own included.
    for (const text of ["Dinner at seven", "On my way"]) {
      const line = screen.getByText(text);
      expect(line).toHaveClass("whitespace-pre-wrap");
      expect(line.className).not.toMatch(/\bbg-(brand|card)\b/);
    }
    expect(messageOf(own)).not.toHaveClass("flex-row-reverse");
    // The member's own message shows the sender like the others, with the name in Ember.
    expect(within(own).getByRole("img", { name: "Anna" })).toBeVisible();
    expect(within(own).getByText("Anna")).toHaveClass("text-brand-subtle-foreground");
    expect(within(own).getByText("edited")).toBeVisible();
    expect(within(deleted).getByText("Message deleted")).toHaveClass("text-subtle-foreground");
    expect(within(deleted).queryByRole("button", { name: "Message actions" })).toBeNull();
  });

  it("offers each message's actions by its flags", async () => {
    wideScreen();
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ id: MESSAGE_IDS[2], authorId: ANNA, can: allowed({ edit: true, delete: true }) }),
        message({ id: MESSAGE_IDS[1], can: allowed({ edit: false, delete: false }) }),
        message(),
      ]),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await screen.findByRole("heading", { level: 2, name: "General" });
    const [bens, notMine, own] = await threeMessageItems();
    expect(within(notMine).queryByRole("button", { name: "Message actions" })).toBeNull();

    await user.click(within(bens).getByRole("button", { name: "Message actions" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Delete"]);
    await user.keyboard("{Escape}");

    await user.click(within(own).getByRole("button", { name: "Message actions" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Edit",
      "Delete",
    ]);
  });

  it("sends a message with Enter, Shift+Enter starting a new line", async () => {
    const posted: ChatMessage[] = [];
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => posted.toReversed()),
      [`POST ${CONVERSATIONS}/${GENERAL_ID}/messages`]: (call) => {
        const { text } = textBody.parse(call.body);
        const made = message({ id: MESSAGE_IDS[3], authorId: ANNA, text });
        posted.push(made);
        return Response.json(made, { status: 201 });
      },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const box = await screen.findByRole("combobox", { name: "Message" });
    expect(box).toHaveAttribute("maxLength", "4000");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await user.type(box, "See you{Shift>}{Enter}{/Shift}soon");
    expect(box).toHaveValue("See you\nsoon");
    expect(posts(calls)).toHaveLength(0);

    await user.keyboard("{Enter}");

    expect(await screen.findByText(/^See you/)).toHaveClass("whitespace-pre-wrap");
    expect(posts(calls)[0]?.body).toEqual({ text: "See you\nsoon" });
    expect(box).toHaveValue("");
  });

  it("sends once, and clears the box when sent, though the member types on while it sends", async () => {
    const answer = Promise.withResolvers<Response>();
    const calls = stubApi({
      ...platform(),
      ...opened(general()),
      [`POST ${CONVERSATIONS}/${GENERAL_ID}/messages`]: () => answer.promise,
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const box = await screen.findByRole("combobox", { name: "Message" });
    await user.type(box, "Hi{Enter}");
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    await user.type(box, "!{Enter}");
    answer.resolve(
      Response.json(message({ id: MESSAGE_IDS[3], authorId: ANNA, text: "Hi" }), { status: 201 }),
    );

    await waitFor(() => {
      expect(box).toHaveValue("");
    });
    expect(posts(calls)).toHaveLength(1);
  });

  it("loads older messages above the ones shown", async () => {
    const calls = stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}/${GENERAL_ID}`]: () => general(),
      [`GET ${CONVERSATIONS}/${GENERAL_ID}/messages`]: (call) =>
        call.query.get("cursor") === "older"
          ? { messages: [message({ id: MESSAGE_IDS[1], text: "Earlier" })], nextCursor: null }
          : { messages: [message()], nextCursor: "older" },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Load older messages" }));

    await waitFor(async () => {
      expect((await messageItems()).map((item) => messageText(item))).toEqual([
        "Earlier",
        "Dinner at seven",
      ]);
    });
    expect(screen.queryByRole("button", { name: "Load older messages" })).toBeNull();
    expect(calls.filter((call) => call.path.endsWith("/messages"))).toHaveLength(2);
  });

  it("edits the member's own message in place", async () => {
    wideScreen();
    let current = message({ authorId: ANNA, can: allowed({ edit: true, delete: true }) });
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [current]),
      [`PATCH ${CHAT}/messages/${MESSAGE_IDS[0]}`]: (call) => {
        current = { ...current, text: textBody.parse(call.body).text, editedAt: AT };
        return current;
      },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    const box = screen.getByRole("combobox", { name: "Edit the message" });
    expect(box).toHaveValue("Dinner at seven");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("combobox", { name: "Edit the message" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    await user.clear(screen.getByRole("combobox", { name: "Edit the message" }));
    await user.type(screen.getByRole("combobox", { name: "Edit the message" }), "Dinner at eight");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Dinner at eight")).toBeVisible();
    expect(screen.getByText("edited")).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      text: "Dinner at eight",
    });
  });

  it("deletes a message once confirmed", async () => {
    wideScreen();
    let current = message();
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [current]),
      [`DELETE ${CHAT}/messages/${MESSAGE_IDS[0]}`]: () => {
        current = { ...current, text: "", deletedAt: AT };
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this message?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Message deleted")).toBeVisible();
    expect(screen.queryByText("Dinner at seven")).toBeNull();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("opens a message's actions in a sheet on a long press on a phone, with no toolbar by the message", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ authorId: ANNA, can: allowed({ edit: true, reply: true, react: true }) }),
      ]),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const text = await screen.findByText("Dinner at seven");
    expect(screen.queryByRole("button", { name: "Message actions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();

    // A tap is not a long press.
    fireEvent.pointerDown(text, { pointerType: "touch" });
    fireEvent.pointerUp(text, { pointerType: "touch" });
    await new Promise((resolve) => setTimeout(resolve, LONG_PRESS_MS + 50));
    expect(screen.queryByRole("dialog", { name: "Message actions" })).toBeNull();

    fireEvent.pointerDown(text, { pointerType: "touch" });
    const sheet = await screen.findByRole(
      "dialog",
      { name: "Message actions" },
      { timeout: LONG_PRESS_MS * 3 },
    );
    // Lifting the finger clicks what is under it now; that click doesn't close the sheet again.
    fireEvent.pointerUp(text, { pointerType: "touch" });
    fireEvent.click(document.body);
    expect(sheet).toBeVisible();
    expect(within(sheet).getByRole("group", { name: "Reactions" })).toBeVisible();
    expect(
      within(sheet)
        .getAllByRole("button")
        .map((button) => button.textContent)
        .filter((label) => label === "Reply" || label === "Edit" || label === "Delete"),
    ).toEqual(["Reply", "Edit"]);

    await user.click(within(sheet).getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("combobox", { name: "Edit the message" })).toHaveValue(
      "Dinner at seven",
    );
    expect(screen.queryByRole("dialog", { name: "Message actions" })).toBeNull();
  });

  it("takes no new messages in a direct message whose other member was removed", async () => {
    stubApi({ ...platform(), ...opened(cleosDirect(), () => [message({ authorId: GONE })]) });
    renderApp(`/chat/${CLEO_DM_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 2, name: /^Cleo/ })).toHaveTextContent(
      "CleoRemoved",
    );
    expect(
      screen.getByText("Cleo was removed, so this conversation takes no new messages."),
    ).toBeVisible();
    expect(await screen.findByText("Cleo (removed)", { selector: "strong" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });

  it("has no box to write in for a member who may only read it", async () => {
    stubApi({ ...platform("view"), ...opened(conversation({ can: nothing })) });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 2, name: "General" })).toBeVisible();
    expect(await screen.findByText("No messages yet.")).toBeVisible();
    expect(screen.getByText("You can read this conversation but not write in it.")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Conversation actions" })).toBeNull();
  });

  it("says when it is no longer available", async () => {
    stubApi(platform());
    renderApp(`/chat/${ROOM_ID}`, surfaces);

    expect(await screen.findByText("This conversation is no longer available")).toBeVisible();
    // The header's back arrow and, on a phone, the button under the message.
    const back = screen.getAllByRole("link", { name: "All conversations" });
    expect(back.map((link) => link.getAttribute("href"))).toEqual(["/chat", "/chat"]);
  });
});

describe("a conversation's actions", () => {
  it("are offered by its flags: a room's creator renames and deletes it", async () => {
    wideScreen();
    let current = room();
    const calls = stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}/${ROOM_ID}`]: () => current,
      [`GET ${CONVERSATIONS}/${ROOM_ID}/messages`]: () => ({ messages: [], nextCursor: null }),
      [`PATCH ${CONVERSATIONS}/${ROOM_ID}`]: () => {
        current = room({ name: "Summer" });
        return current;
      },
      [`DELETE ${CONVERSATIONS}/${ROOM_ID}`]: () => new Response(null, { status: 204 }),
    });
    const { user, router } = renderApp(`/chat/${ROOM_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Conversation actions" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Rename",
      "Delete",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    const rename = screen.getByRole("dialog", { name: "Rename the room" });
    const name = within(rename).getByRole("textbox", { name: "Name" });
    expect(name).toHaveValue("Holidays");
    await user.clear(name);
    await user.type(name, "Summer");
    await user.click(within(rename).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Summer" })).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ name: "Summer" });

    await user.click(screen.getByRole("button", { name: "Conversation actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    const confirm = screen.getByRole("dialog", { name: "Delete this room?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/chat");
    });
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("lists a private room's members, read-only without the right to add, and leaves it once confirmed", async () => {
    wideScreen();
    const calls = stubApi({
      ...platform(),
      ...opened(privateRoom()),
      [`DELETE ${CONVERSATIONS}/${PRIVATE_ID}/membership`]: () =>
        new Response(null, { status: 204 }),
    });
    const { user, router } = renderApp(`/chat/${PRIVATE_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Conversation actions" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Members",
      "Leave",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Members" }));
    const drawer = screen.getByRole("dialog", { name: "Members" });
    expect(drawer).toHaveAccessibleDescription("2 members");
    const shown = within(drawer).getByRole("list", { name: "Members" });
    expect(
      within(shown)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([expect.stringContaining("Ben"), expect.stringContaining("Anna")]);
    expect(within(drawer).queryByRole("checkbox")).toBeNull();
    expect(within(drawer).queryByRole("button", { name: "Add" })).toBeNull();
    await user.click(within(drawer).getByRole("button", { name: "Close" }));

    await user.click(screen.getByRole("button", { name: "Conversation actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Leave" }));
    const confirm = screen.getByRole("dialog", { name: "Leave this room?" });
    await user.click(within(confirm).getByRole("button", { name: "Leave" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/chat");
    });
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("adds members to a private room for a member who may", async () => {
    wideScreen();
    let current = conversation({
      ...privateRoom(),
      memberIds: [ANNA],
      can: { ...privateRoom().can, addMembers: true },
    });
    const calls = stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}/${PRIVATE_ID}`]: () => current,
      [`GET ${CONVERSATIONS}/${PRIVATE_ID}/messages`]: () => ({ messages: [], nextCursor: null }),
      [`POST ${CONVERSATIONS}/${PRIVATE_ID}/members`]: () => {
        current = { ...current, memberIds: [ANNA, BEN] };
        return current;
      },
    });
    const { user } = renderApp(`/chat/${PRIVATE_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Conversation actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Members" }));
    const drawer = screen.getByRole("dialog", { name: "Members" });
    expect(within(drawer).getByRole("button", { name: "Add" })).toBeDisabled();
    await user.click(within(drawer).getByRole("checkbox", { name: "Ben" }));
    await user.click(within(drawer).getByRole("button", { name: "Add" }));

    await waitFor(() => {
      expect(drawer).toHaveAccessibleDescription("2 members");
    });
    expect(within(drawer).queryByRole("checkbox")).toBeNull();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ memberIds: [BEN] });
  });

  it("are a sheet on a phone, under the conversation's name", async () => {
    stubApi({ ...platform(), ...opened(room({ pinnedCount: 1 })) });
    const { user } = renderApp(`/chat/${ROOM_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Conversation actions" }));
    const sheet = screen.getByRole("dialog", { name: "Holidays" });
    expect(sheet).toHaveAccessibleDescription("Family room");
    expect(
      within(sheet)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(expect.arrayContaining(["Pinned messages", "Rename", "Delete"]));

    await user.click(within(sheet).getByRole("button", { name: "Rename" }));
    expect(screen.getByRole("dialog", { name: "Rename the room" })).toBeVisible();
  });
});

/** An empty answer, as a reaction or a pin gets. */
const noContent = () => new Response(null, { status: 204 });

/** Where the member's reaction with the (encoded) emoji goes on the first message. */
const reactionPath = (emoji: string) => `${CHAT}/messages/${MESSAGE_IDS[0]}/reactions/${emoji}`;

const CARL = "c725a9da-e8f9-4178-a9ba-c5d6e7f8091a";
const typing = (memberId: string): LiveEvent => ({
  type: typingEvent.type,
  occurredAt: AT,
  conversationId: GENERAL_ID,
  memberId,
});

async function openWithLiveUpdates(messages: () => readonly ChatMessage[] = () => [message()]) {
  stubApi({ ...platform(), ...opened(general(), messages) });
  const live = liveServer();
  renderApp(`/chat/${GENERAL_ID}`, surfaces, live.createClient);
  await screen.findByText("Dinner at seven");
  return live;
}

/** The polite live region above the composer. */
function typingLine(): HTMLElement {
  const region = document.querySelector<HTMLElement>('[aria-live="polite"]');
  if (region === null) throw new Error("Expected the typing line.");
  return region;
}

/** A message the member posted, as the server answers it. */
const posted = (text: string) => message({ id: MESSAGE_IDS[3], authorId: ANNA, text });

describe("replies", () => {
  it("quotes the message replied to, and brings it into view from the quote", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({
          id: MESSAGE_IDS[2],
          text: "Too late",
          replyTo: {
            messageId: MESSAGE_IDS[3],
            authorId: ANNA,
            text: null,
            fileCount: 0,
            firstFileName: null,
            link: null,
            deleted: true,
          },
        }),
        message({
          id: MESSAGE_IDS[1],
          authorId: ANNA,
          text: "Yes",
          replyTo: {
            messageId: MESSAGE_IDS[0],
            authorId: BEN,
            text: `Dinner at seven, <@${ANNA}>?`,
            fileCount: 0,
            firstFileName: null,
            link: null,
            deleted: false,
          },
        }),
        message(),
      ]),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [bens, reply, toDeleted] = await threeMessageItems();
    const quote = within(reply).getByRole("button", { name: "Go to the message from Ben" });
    expect(quote).toHaveTextContent("BenDinner at seven, @Anna?");
    expect(messageText(reply)).toBe("BenDinner at seven, @Anna?Yes");
    const deletedQuote = within(toDeleted).getByRole("button", {
      name: "Go to the message from Anna",
    });
    expect(deletedQuote).toHaveTextContent("AnnaMessage deleted");

    expect(messageOf(bens)).not.toHaveAttribute("data-highlighted");
    await user.click(quote);
    expect(messageOf(bens)).toHaveAttribute("data-highlighted");

    // The original isn't loaded: nothing else happens.
    await user.click(deletedQuote);
    expect(messageOf(toDeleted)).not.toHaveAttribute("data-highlighted");
  });

  it("replies to a message from its toolbar, cancelled by the X or Escape", async () => {
    wideScreen();
    const sent: ChatMessage[] = [];
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [...sent, message({ can: allowed({ reply: true }) })]),
      [`POST ${CONVERSATIONS}/${GENERAL_ID}/messages`]: (call) => {
        const made = posted(textBody.parse(call.body).text);
        sent.unshift(made);
        return Response.json(made, { status: 201 });
      },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Reply" }));
    const bar = screen.getByRole("group", { name: "Replying to Ben" });
    expect(bar).toHaveTextContent("Replying to BenDinner at seven");
    expect(screen.getByRole("combobox", { name: "Message" })).toHaveFocus();

    await user.click(within(bar).getByRole("button", { name: "Cancel reply" }));
    expect(screen.queryByRole("group", { name: "Replying to Ben" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Reply" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Replying to Ben" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Reply" }));
    await user.keyboard("On it{Enter}");

    expect(await screen.findByText("On it")).toBeVisible();
    expect(posts(calls)[0]?.body).toEqual({ text: "On it", replyToId: MESSAGE_IDS[0] });
    expect(screen.queryByRole("group", { name: "Replying to Ben" })).toBeNull();
  });
});

describe("mentions", () => {
  it("shows each mention by name, a removed member marked and one nobody knows as such", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ text: `<@${ANNA}>, <@${GONE}> and <@${CLEO_DM_ID}> said hi` }),
      ]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    expect(await screen.findByText("@Anna")).toHaveClass("font-semibold");
    expect(screen.getByText("@Cleo (removed)")).not.toHaveClass("font-semibold");
    const [item] = await messageItems();
    expect(messageText(item!)).toBe(
      "@Anna, @Cleo (removed) and @someone no longer in the family said hi",
    );
  });

  it("offers those who see the conversation after @, and sends the pick as a token", async () => {
    const sent: ChatMessage[] = [];
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => sent),
      [`POST ${CONVERSATIONS}/${GENERAL_ID}/messages`]: (call) => {
        const made = posted(textBody.parse(call.body).text);
        sent.unshift(made);
        return Response.json(made, { status: 201 });
      },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const box = await screen.findByRole("combobox", { name: "Message" });
    await user.type(box, "Hi @");
    // Neither the member writing nor a removed member.
    const list = screen.getByRole("listbox", { name: "Members" });
    expect(within(list).getAllByRole("option")).toEqual([
      within(list).getByRole("option", { name: "Ben" }),
    ]);
    await user.keyboard("{Enter}");
    expect(box).toHaveValue("Hi @Ben ");
    await user.keyboard("dinner?{Enter}");

    expect(await screen.findByText("@Ben")).toBeVisible();
    expect(posts(calls)[0]?.body).toEqual({ text: `Hi <@${BEN}> dinner?` });
  });

  it("offers a private room's own members only", async () => {
    stubApi({
      ...platform(),
      ...opened(conversation({ ...privateRoom(), memberIds: [ANNA] })),
    });
    const { user } = renderApp(`/chat/${PRIVATE_ID}`, surfaces);

    await user.type(await screen.findByRole("combobox", { name: "Message" }), "@");
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("edits a message with its mentions as names, saving them as tokens", async () => {
    wideScreen();
    let current = message({
      authorId: ANNA,
      text: `<@${BEN}> dinner?`,
      can: allowed({ edit: true }),
    });
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [current]),
      [`PATCH ${CHAT}/messages/${MESSAGE_IDS[0]}`]: (call) => {
        current = { ...current, text: textBody.parse(call.body).text, editedAt: AT };
        return current;
      },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    const box = screen.getByRole("combobox", { name: "Edit the message" });
    expect(box).toHaveValue("@Ben dinner?");
    await user.type(box, " At seven");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("edited")).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      text: `<@${BEN}> dinner? At seven`,
    });
  });
});

describe("reactions", () => {
  const thumbsUp = encodeURIComponent("👍");
  const redHeart = encodeURIComponent("❤️");
  const party = encodeURIComponent("🎉");

  it("shows a chip per emoji, named by who reacted, and toggles the member's own", async () => {
    let current = message({
      reactions: [
        { emoji: "👍", memberIds: [BEN, ANNA] },
        { emoji: "❤️", memberIds: [BEN] },
      ],
      can: allowed({ react: true }),
    });
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [current]),
      [`DELETE ${reactionPath(thumbsUp)}`]: () => {
        current = {
          ...current,
          reactions: [
            { emoji: "👍", memberIds: [BEN] },
            { emoji: "❤️", memberIds: [BEN] },
          ],
        };
        return noContent();
      },
      [`PUT ${reactionPath(redHeart)}`]: noContent,
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const chips = await screen.findByRole("group", { name: "Reactions" });
    const mine = within(chips).getByRole("button", { name: "Thumbs up: Ben and you" });
    expect(mine).toHaveAttribute("aria-pressed", "true");
    expect(mine).toHaveTextContent("👍2");
    const heart = within(chips).getByRole("button", { name: "Red heart: Ben" });
    expect(heart).toHaveAttribute("aria-pressed", "false");

    await user.click(mine);
    expect(await within(chips).findByRole("button", { name: "Thumbs up: Ben" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await user.click(heart);

    await waitFor(() => {
      expect(
        calls
          .filter((call) => call.path.includes("/reactions/"))
          .map((call) => `${call.method} ${call.path}`),
      ).toEqual([`DELETE ${reactionPath(thumbsUp)}`, `PUT ${reactionPath(redHeart)}`]);
    });
  });

  it("adds a reaction from the six quick ones or the fuller set", async () => {
    wideScreen();
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [message({ can: allowed({ react: true }) })]),
      [`PUT ${reactionPath(thumbsUp)}`]: noContent,
      [`PUT ${reactionPath(party)}`]: noContent,
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Add reaction" }));
    let picker = screen.getByRole("dialog", { name: "Reactions" });
    expect(
      within(picker)
        .getAllByRole("button", { pressed: false })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Thumbs up",
      "Red heart",
      "Face with tears of joy",
      "Face with open mouth",
      "Crying face",
      "Folded hands",
    ]);
    await user.click(within(picker).getByRole("button", { name: "Thumbs up" }));
    expect(screen.queryByRole("dialog", { name: "Reactions" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Add reaction" }));
    picker = screen.getByRole("dialog", { name: "Reactions" });
    await user.click(within(picker).getByRole("button", { name: "More reactions" }));
    expect(
      within(picker)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Smileys", "Hearts", "Hands", "Celebration", "Everyday"]);
    await user.click(within(picker).getByRole("button", { name: "Party popper" }));

    await waitFor(() => {
      expect(
        calls
          .filter((call) => call.method === "PUT" && call.path.includes("/reactions/"))
          .map((call) => call.path),
      ).toEqual([reactionPath(thumbsUp), reactionPath(party)]);
    });
  });

  it("shows the reactions read-only, with nothing to add, to a member who may not react", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [message({ reactions: [{ emoji: "👍", memberIds: [BEN] }] })]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const chip = await screen.findByRole("button", { name: "Thumbs up: Ben" });
    expect(chip).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
  });
});

describe("pins", () => {
  it("pins and unpins from a message's menu, and marks a pinned message", async () => {
    wideScreen();
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ id: MESSAGE_IDS[1], text: "Bring bread", can: allowed({ pin: true }) }),
        message({ pinned: { by: BEN, at: AT }, can: allowed({ pin: true }) }),
      ]),
      [`PUT ${CHAT}/messages/${MESSAGE_IDS[1]}/pin`]: noContent,
      [`DELETE ${CHAT}/messages/${MESSAGE_IDS[0]}/pin`]: noContent,
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [pinned, other] = await messageItems();
    expect(within(pinned!).getByText("Pinned")).toBeVisible();
    expect(within(other!).queryByText("Pinned")).toBeNull();

    await user.click(within(other!).getByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Pin" }));
    await user.click(within(pinned!).getByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Unpin" }));

    await waitFor(() => {
      expect(calls.filter((call) => call.path.endsWith("/pin")).map((call) => call.method)).toEqual(
        ["PUT", "DELETE"],
      );
    });
  });

  it("says when a pin or a reaction fails", async () => {
    wideScreen();
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({
          reactions: [{ emoji: "👍", memberIds: [BEN] }],
          can: allowed({ pin: true, react: true }),
        }),
      ]),
      [`PUT ${CHAT}/messages/${MESSAGE_IDS[0]}/pin`]: () => problem("/problems/internal", 500),
      [`PUT ${reactionPath(encodeURIComponent("👍"))}`]: () => problem("/problems/internal", 500),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [item] = await messageItems();
    await user.click(within(item!).getByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Pin" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Thumbs up: Ben" }));
    await waitFor(() => {
      expect(screen.getAllByText("Something went wrong. Try again.")).toHaveLength(2);
    });
  });

  it("lists the pinned messages in a drawer, unpins one, and goes to another", async () => {
    let pinned = [
      message({
        id: MESSAGE_IDS[1],
        text: "Bring bread",
        pinned: { by: ANNA, at: AT },
        can: allowed({ pin: true }),
      }),
      message({ pinned: { by: BEN, at: AT } }),
    ];
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => pinned),
      [`GET ${CONVERSATIONS}/${GENERAL_ID}`]: () => conversation({ pinnedCount: pinned.length }),
      [`GET ${CONVERSATIONS}/${GENERAL_ID}/pins`]: () => ({
        pins: pinned.map((pinnedMessage) => ({
          message: pinnedMessage,
          pinnedBy: pinnedMessage.pinned?.by ?? BEN,
          pinnedAt: AT,
        })),
      }),
      [`DELETE ${CHAT}/messages/${MESSAGE_IDS[1]}/pin`]: () => {
        pinned = pinned.slice(1);
        return noContent();
      },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "2 pinned" }));
    const drawer = screen.getByRole("dialog", { name: "Pinned messages" });
    const items = await within(drawer).findAllByRole("listitem");
    expect(items.map((item) => within(item).getAllByRole("button")[0]?.textContent)).toEqual([
      "BenBring bread",
      "BenDinner at seven",
    ]);
    // Only where the member may.
    expect(within(items[1]!).queryByRole("button", { name: "Unpin" })).toBeNull();

    await user.click(within(items[0]!).getByRole("button", { name: "Unpin" }));
    // Behind the modal drawer, so hidden from assistive technology meanwhile.
    expect(await screen.findByRole("button", { name: "1 pinned", hidden: true })).toBeVisible();
    await waitFor(() => {
      expect(within(drawer).getAllByRole("listitem")).toHaveLength(1);
    });
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);

    await user.click(within(drawer).getByRole("button", { name: /Dinner at seven/ }));
    expect(screen.queryByRole("dialog", { name: "Pinned messages" })).toBeNull();
    const [shown] = await messageItems();
    await waitFor(() => {
      expect(messageOf(shown!)).toHaveAttribute("data-highlighted");
    });
  });

  it("shows no pinned bar while nothing is pinned", async () => {
    stubApi({ ...platform(), ...opened(general(), () => [message()]) });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await screen.findByText("Dinner at seven");
    expect(screen.queryByRole("button", { name: /pinned/ })).toBeNull();
  });
});

describe("a message's replies, reactions and pins by its flags", () => {
  it("offers Reply, Pin and Add reaction only where allowed", async () => {
    wideScreen();
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ id: MESSAGE_IDS[1], can: allowed() }),
        message({ can: allowed({ reply: true, react: true, pin: true }) }),
      ]),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [all, none] = await messageItems();
    expect(within(none!).queryByRole("button", { name: "Message actions" })).toBeNull();
    expect(within(none!).queryByRole("button", { name: "Add reaction" })).toBeNull();
    expect(within(all!).getByRole("button", { name: "Add reaction" })).toBeVisible();

    // Reply is a button of the toolbar of its own; the menu holds the rest.
    expect(within(none!).queryByRole("button", { name: "Reply" })).toBeNull();
    expect(within(all!).getByRole("button", { name: "Reply" })).toBeVisible();
    await user.click(within(all!).getByRole("button", { name: "Message actions" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Pin"]);
  });
});

describe("the typing line", () => {
  it("names one or two members typing, and says several for three or more, never the member", async () => {
    const live = await openWithLiveUpdates();
    expect(typingLine()).toBeEmptyDOMElement();

    live.send(typing(ANNA));
    expect(typingLine()).toBeEmptyDOMElement();
    live.send(typing(BEN));
    expect(typingLine()).toHaveTextContent("Ben is typing…");
    live.send(typing(GONE));
    expect(typingLine()).toHaveTextContent("Ben and Cleo (removed) are typing…");
    live.send(typing(CARL));
    expect(typingLine()).toHaveTextContent("Several people are typing…");
  });

  it("drops a member 5 seconds after their last typing event", async () => {
    const live = await openWithLiveUpdates();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    live.send(typing(BEN));
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    live.send(typing(BEN));
    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(typingLine()).toHaveTextContent("Ben is typing…");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(typingLine()).toBeEmptyDOMElement();
  });

  it("drops a member at once when their message arrives", async () => {
    let current: ChatMessage[] = [message()];
    const live = await openWithLiveUpdates(() => current);
    live.send(typing(BEN));
    live.send(typing(GONE));
    expect(typingLine()).toHaveTextContent("Ben and Cleo (removed) are typing…");

    current = [message({ id: MESSAGE_IDS[1], text: "Bring bread" }), ...current];
    live.send({
      type: messagePostedEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: GENERAL_ID,
      messageId: MESSAGE_IDS[1],
    });

    expect(await screen.findByText("Bring bread")).toBeVisible();
    await waitFor(() => {
      expect(typingLine()).toHaveTextContent("Cleo (removed) is typing…");
    });
  });

  it("drops a member when their message is the conversation's first", async () => {
    let current: ChatMessage[] = [];
    stubApi({ ...platform(), ...opened(general(), () => current) });
    const live = liveServer();
    renderApp(`/chat/${GENERAL_ID}`, surfaces, live.createClient);
    expect(await screen.findByText("No messages yet.")).toBeVisible();
    live.send(typing(BEN));
    live.send(typing(GONE));
    expect(typingLine()).toHaveTextContent("Ben and Cleo (removed) are typing…");

    current = [message({ id: MESSAGE_IDS[1], text: "Bring bread" })];
    live.send({
      type: messagePostedEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: GENERAL_ID,
      messageId: MESSAGE_IDS[1],
    });

    expect(await screen.findByText("Bring bread")).toBeVisible();
    await waitFor(() => {
      expect(typingLine()).toHaveTextContent("Cleo (removed) is typing…");
    });
  });

  it("tells the others the member is typing at most every 3 seconds, never for an empty box", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const calls = stubApi({
      ...platform(),
      ...opened(general()),
      [`POST ${CONVERSATIONS}/${GENERAL_ID}/typing`]: () => new Response(null, { status: 204 }),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);
    const told = () => calls.filter((call) => call.path.endsWith("/typing")).length;

    const box = await screen.findByRole("combobox", { name: "Message" });
    await user.type(box, " ");
    expect(told()).toBe(0);
    await user.type(box, "Hi");
    expect(told()).toBe(1);
    vi.setSystemTime(Date.now() + 2999);
    await user.type(box, "!");
    expect(told()).toBe(1);
    vi.setSystemTime(Date.now() + 1);
    await user.type(box, "!");
    expect(told()).toBe(2);
  });
});

describe("live updates", () => {
  it("shows a message another member posts", async () => {
    let current: ChatMessage[] = [message()];
    stubApi({ ...platform(), ...opened(general(), () => current) });
    const live = liveServer();
    renderApp(`/chat/${GENERAL_ID}`, surfaces, live.createClient);
    await screen.findByText("Dinner at seven");

    current = [message({ id: MESSAGE_IDS[1], text: "Bring bread" }), ...current];
    live.send({
      type: messagePostedEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: GENERAL_ID,
      messageId: MESSAGE_IDS[1],
    });

    expect(await screen.findByText("Bring bread")).toBeVisible();
  });

  it("gives way when the open conversation is hidden from the member", async () => {
    let shown = true;
    stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}/${PRIVATE_ID}`]: () =>
        shown ? privateRoom() : problem("/problems/not-found", 404),
      [`GET ${CONVERSATIONS}/${PRIVATE_ID}/messages`]: () => ({ messages: [], nextCursor: null }),
    });
    const live = liveServer();
    renderApp(`/chat/${PRIVATE_ID}`, surfaces, live.createClient);
    await screen.findByRole("heading", { level: 2, name: "Surprise" });

    shown = false;
    live.send({
      type: conversationHiddenEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: PRIVATE_ID,
    });

    expect(await screen.findByText("This conversation is no longer available")).toBeVisible();
  });
});

describe("the surface's live queries", () => {
  const conversationEventTypes: readonly string[] = [
    conversationShownEvent,
    conversationChangedEvent,
    conversationHiddenEvent,
  ].map((definition) => definition.type);
  const messageEventTypes = [messagePostedEvent, messageEditedEvent, messageDeletedEvent].map(
    (definition) => definition.type,
  );

  it.each(conversationEventTypes)(
    "%s makes the conversations, that conversation, the unread count and its read positions out of date",
    (type) => {
      const queriesOf = chatSurface.liveQueries?.[type];
      expect(queriesOf?.({ type, occurredAt: AT, sequence: 4, conversationId: ROOM_ID })).toEqual([
        conversationsQueryKey,
        conversationQueryKey(ROOM_ID),
        unreadCountQueryKey,
        readPositionsQueryKey(ROOM_ID),
      ]);
      expect(conversationsQueryKey).toEqual(["chat", "conversations"]);
      expect(conversationQueryKey(ROOM_ID)).toEqual(["chat", "conversation", ROOM_ID]);
    },
  );

  it.each(messageEventTypes)(
    "%s makes the conversations, that conversation's messages, the unread count and its read positions out of date",
    (type) => {
      const queriesOf = chatSurface.liveQueries?.[type];
      expect(
        queriesOf?.({
          type,
          occurredAt: AT,
          sequence: 4,
          conversationId: ROOM_ID,
          messageId: MESSAGE_IDS[0],
        }),
      ).toEqual([
        conversationsQueryKey,
        messagesQueryKey(ROOM_ID),
        unreadCountQueryKey,
        readPositionsQueryKey(ROOM_ID),
      ]);
      expect(messagesQueryKey(ROOM_ID)).toEqual(["chat", "messages", ROOM_ID]);
    },
  );

  it("covers every event of chat, typing by its handler rather than a query, and the platform's that change links", () => {
    expect(
      [
        ...Object.keys(chatSurface.liveQueries ?? {}),
        ...Object.keys(chatSurface.liveHandlers ?? {}),
      ].toSorted(),
    ).toEqual(
      [
        ...chatEvents.map((definition) => definition.type),
        moduleSwitchedEvent.type,
        permissionsChangedEvent.type,
      ].toSorted(),
    );
    expect(chatSurface.liveQueries?.[typingEvent.type]).toBeUndefined();
  });

  it.each([moduleSwitchedEvent.type, permissionsChangedEvent.type])(
    "%s makes every conversation's messages and pins, and the conversations, out of date",
    (type) => {
      const queriesOf = chatSurface.liveQueries?.[type];
      expect(queriesOf?.({ type, occurredAt: AT, sequence: 4, moduleKey: "notes" })).toEqual([
        messagesQueryPrefix,
        pinsQueryPrefix,
        conversationsQueryKey,
      ]);
      expect(messagesQueryPrefix).toEqual(["chat", "messages"]);
      expect(pinsQueryPrefix).toEqual(["chat", "pins"]);
    },
  );

  it("chat.reactions-changed makes that conversation's messages out of date", () => {
    const queriesOf = chatSurface.liveQueries?.[reactionsChangedEvent.type];
    expect(
      queriesOf?.({
        type: reactionsChangedEvent.type,
        occurredAt: AT,
        sequence: 4,
        conversationId: ROOM_ID,
        messageId: MESSAGE_IDS[0],
      }),
    ).toEqual([messagesQueryKey(ROOM_ID)]);
  });

  it("chat.pins-changed makes the messages, the pins and that conversation out of date", () => {
    const queriesOf = chatSurface.liveQueries?.[pinsChangedEvent.type];
    expect(
      queriesOf?.({
        type: pinsChangedEvent.type,
        occurredAt: AT,
        sequence: 4,
        conversationId: ROOM_ID,
        messageId: MESSAGE_IDS[0],
      }),
    ).toEqual([messagesQueryKey(ROOM_ID), pinsQueryKey(ROOM_ID), conversationQueryKey(ROOM_ID)]);
    expect(pinsQueryKey(ROOM_ID)).toEqual(["chat", "pins", ROOM_ID]);
  });

  it("refetches the conversations alone for an event it can't read", () => {
    const queriesOf = chatSurface.liveQueries?.[messagePostedEvent.type];
    expect(
      queriesOf?.({
        type: messagePostedEvent.type,
        occurredAt: AT,
        sequence: 4,
        conversationId: "not-an-id",
      }),
    ).toEqual([conversationsQueryKey]);
  });

  it("drops a hidden conversation's own queries", () => {
    const queriesOf = chatSurface.liveRemovedQueries?.[conversationHiddenEvent.type];
    expect(
      queriesOf?.({
        type: conversationHiddenEvent.type,
        occurredAt: AT,
        sequence: 4,
        conversationId: ROOM_ID,
      }),
    ).toEqual([
      conversationQueryKey(ROOM_ID),
      messagesQueryKey(ROOM_ID),
      readPositionsQueryKey(ROOM_ID),
    ]);
  });
});

const UPLOADS = "/api/v1/uploads";
const MESSAGES = `${CONVERSATIONS}/${GENERAL_ID}/messages`;

/** The stored file an upload of the nth file picked becomes. */
const fileIdOf = (index: number) => `c0ffee00-0000-4000-8000-${String(index).padStart(12, "0")}`;

/** Where the fake server keeps the upload of a file, by its name. */
const uploadPathOf = (name: string) => `${UPLOADS}/${name.replace(/[^a-z0-9]/gi, "-")}`;

/** The name a tus create carries in its `Upload-Metadata`. */
function uploadNameOf(call: ApiCall): string {
  const encoded = call.headers.get("Upload-Metadata")?.split(",")[0]?.split(" ")[1] ?? "";
  return atob(encoded);
}

/** The answer to the PATCH that finishes an upload. */
const finished = (fileId: string) =>
  new Response(null, { status: 204, headers: { "Upload-File-Id": fileId } });

/**
 * tus endpoints that take each named file in one PATCH; `routes` stand in for any of them, such as
 * a create that is refused or a PATCH that waits.
 */
function tus(names: readonly string[], routes: ApiRoutes = {}): ApiRoutes {
  const endpoints: Record<string, ApiRoutes[string]> = {
    [`POST ${UPLOADS}`]: (call) =>
      new Response(null, { status: 201, headers: { Location: uploadPathOf(uploadNameOf(call)) } }),
  };
  names.forEach((name, index) => {
    endpoints[`PATCH ${uploadPathOf(name)}`] = () => finished(fileIdOf(index));
    endpoints[`DELETE ${uploadPathOf(name)}`] = () => new Response(null, { status: 204 });
  });
  return { ...endpoints, ...routes };
}

const fileNamed = (name: string, type = "application/pdf") => new File(["abcd"], name, { type });

/** A file of a message, as the server lists it. */
const messageFile = (
  index: number,
  name: string,
  mediaType: string,
  kind: "image" | "video" | "audio" | "file",
  copies = false,
) => ({
  id: fileIdOf(index),
  name,
  mediaType,
  size: 84_000,
  kind,
  url: `${CHAT}/files/${fileIdOf(index)}`,
  thumbnailUrl: copies ? `${CHAT}/files/${fileIdOf(index)}/thumbnail` : null,
  displayUrl: copies ? `${CHAT}/files/${fileIdOf(index)}/display` : null,
  width: copies ? 4000 : null,
  height: copies ? 3000 : null,
});

/** A body of a post with files, as the server reads it. */
const filesBody = z.strictObject({
  text: z.string().optional(),
  fileIds: z.array(z.uuid()).optional(),
  replyToId: z.uuid().optional(),
});

/** Opens General with the given routes besides, and answers the composer's file input and Send. */
async function openComposer(routes: ApiRoutes) {
  const calls = stubApi({ ...platform(), ...opened(general()), ...routes });
  const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);
  const input = await screen.findByLabelText("Files to attach");
  return { calls, user, input, send: screen.getByRole("button", { name: "Send" }) };
}

describe("files in messages", () => {
  it("uploads files as soon as they are attached, shows their progress, and sends once they finish", async () => {
    const big = new File([new Uint8Array(5 * 1024 * 1024)], "video.mov", {
      type: "video/quicktime",
    });
    const rest = Promise.withResolvers<Response>();
    let patches = 0;
    const { calls, user, input, send } = await openComposer({
      ...tus(["video.mov"], {
        [`PATCH ${uploadPathOf("video.mov")}`]: () => {
          patches += 1;
          return patches === 1
            ? new Response(null, { status: 204, headers: { "Upload-Offset": "4194304" } })
            : rest.promise;
        },
      }),
      [`POST ${MESSAGES}`]: () =>
        Response.json(
          message({
            id: MESSAGE_IDS[3],
            authorId: ANNA,
            text: "",
            files: [messageFile(0, "video.mov", "video/quicktime", "video")],
          }),
          { status: 201 },
        ),
    });
    expect(screen.getByRole("button", { name: "Attach files" })).toBeVisible();
    expect(send).toBeDisabled();

    await user.upload(input, big);

    const bar = await screen.findByRole("progressbar", { name: "Upload of video.mov" });
    await waitFor(() => {
      expect(bar).toHaveAttribute("aria-valuenow", "4194304");
    });
    expect(send).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(posts(calls)).toHaveLength(0);

    rest.resolve(finished(fileIdOf(0)));
    await waitFor(() => {
      expect(send).toBeEnabled();
    });
    await user.click(send);

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(filesBody.parse(posts(calls)[0]?.body)).toEqual({ fileIds: [fileIdOf(0)] });
    await waitFor(() => {
      expect(screen.queryByRole("progressbar", { name: "Upload of video.mov" })).toBeNull();
    });
    expect(send).toBeDisabled();
  });

  it("uploads two files at a time, and posts text with the files in the order picked", async () => {
    const names = ["a.pdf", "b.pdf", "c.pdf"];
    const waiting = names.map(() => Promise.withResolvers<Response>());
    const { calls, user, input, send } = await openComposer({
      ...tus(
        names,
        Object.fromEntries(
          names.map((name, index) => [
            `PATCH ${uploadPathOf(name)}`,
            () => waiting[index]?.promise ?? finished(fileIdOf(index)),
          ]),
        ),
      ),
      [`POST ${MESSAGES}`]: () =>
        Response.json(message({ id: MESSAGE_IDS[3], authorId: ANNA }), { status: 201 }),
    });

    await user.upload(
      input,
      names.map((name) => fileNamed(name)),
    );
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(2);
    });
    expect(screen.getByText("Waiting, 4 B")).toBeVisible();

    waiting[0]?.resolve(finished(fileIdOf(0)));
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(3);
    });
    waiting[2]?.resolve(finished(fileIdOf(2)));
    waiting[1]?.resolve(finished(fileIdOf(1)));
    await user.type(screen.getByRole("combobox", { name: "Message" }), "Tickets");
    await waitFor(() => {
      expect(send).toBeEnabled();
    });
    await user.click(send);

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toEqual({
      text: "Tickets",
      fileIds: [fileIdOf(0), fileIdOf(1), fileIdOf(2)],
    });
  });

  it("keeps the first ten files of a message and says so", async () => {
    const names = Array.from({ length: 11 }, (_, index) => `file-${String(index)}.txt`);
    const { user, input } = await openComposer(tus(names));

    await user.upload(
      input,
      names.map((name) => fileNamed(name, "text/plain")),
    );

    expect(await screen.findByText("You can attach up to 10 files to a message")).toBeVisible();
    expect(screen.getAllByRole("progressbar")).toHaveLength(10);
    expect(screen.queryByText("file-10.txt")).toBeNull();
  });

  it("names the limit when a file is too large, and says when the server's storage is nearly full", async () => {
    const { user, input, send } = await openComposer(
      tus(["notes.txt"], {
        [`POST ${UPLOADS}`]: (call) => {
          const name = uploadNameOf(call);
          if (name === "big.mov") {
            const tooLarge = problem(problemTypes.uploadTooLarge, 413);
            tooLarge.headers.set("Tus-Max-Size", String(100 * 1024 * 1024));
            return tooLarge;
          }
          if (name === "song.mp3") return problem(problemTypes.storageNearlyFull, 507);
          if (name === "notes.txt") {
            return new Response(null, {
              status: 201,
              headers: { Location: uploadPathOf(name) },
            });
          }
          return problem("/problems/internal", 500);
        },
      }),
    );

    await user.upload(input, [
      fileNamed("big.mov", "video/quicktime"),
      fileNamed("song.mp3", "audio/mpeg"),
      fileNamed("broken.bin", "application/octet-stream"),
      fileNamed("notes.txt", "text/plain"),
    ]);

    expect(await screen.findByText("big.mov is larger than 100 MB")).toBeVisible();
    expect(
      await screen.findByText(
        "The server's storage is nearly full. Ask an admin to free some space.",
      ),
    ).toBeVisible();
    expect(await screen.findByText("Upload failed")).toBeVisible();
    expect(await screen.findByText("Uploaded, 4 B")).toBeVisible();
    // Send waits until every failed file is removed.
    expect(send).toBeDisabled();
    for (const name of ["big.mov", "song.mp3", "broken.bin"]) {
      await user.click(screen.getByRole("button", { name: `Remove ${name}` }));
    }
    expect(send).toBeEnabled();
  });

  it("cancels a file while it uploads, and retries one that failed", async () => {
    let creates = 0;
    const { calls, user, input } = await openComposer(
      tus(["slow.pdf", "flaky.pdf"], {
        [`PATCH ${uploadPathOf("slow.pdf")}`]: () => new Promise<Response>(() => undefined),
        [`POST ${UPLOADS}`]: (call) => {
          const name = uploadNameOf(call);
          if (name === "flaky.pdf") {
            creates += 1;
            if (creates === 1) return problem("/problems/internal", 500);
          }
          return new Response(null, { status: 201, headers: { Location: uploadPathOf(name) } });
        },
      }),
    );

    await user.upload(input, [fileNamed("slow.pdf"), fileNamed("flaky.pdf")]);

    await user.click(await screen.findByRole("button", { name: "Cancel upload of slow.pdf" }));
    expect(screen.queryByText("slow.pdf")).toBeNull();
    await waitFor(() => {
      expect(
        calls.some((call) => call.method === "DELETE" && call.path === uploadPathOf("slow.pdf")),
      ).toBe(true);
    });

    await user.click(await screen.findByRole("button", { name: "Retry upload of flaky.pdf" }));
    expect(await screen.findByText("Uploaded, 4 B")).toBeVisible();
    expect(screen.getByRole("button", { name: "Remove flaky.pdf" })).toBeVisible();
  });

  it("keeps the text and asks to attach the files again when the server can't use them", async () => {
    const { user, input, send } = await openComposer({
      ...tus(["gone.pdf"]),
      [`POST ${MESSAGES}`]: () =>
        problem(problemTypes.validationFailed, 422, { reasons: ["file-not-usable"] }),
    });

    await user.upload(input, fileNamed("gone.pdf"));
    await user.type(screen.getByRole("combobox", { name: "Message" }), "Here it is");
    await waitFor(() => {
      expect(send).toBeEnabled();
    });
    await user.click(send);

    expect(
      await screen.findByText("The files couldn't be attached. Attach them again."),
    ).toBeVisible();
    expect(screen.queryByText("gone.pdf")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Message" })).toHaveValue("Here it is");
  });

  it("shows a message's files: video and audio play, other files and images download by name", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({
          id: MESSAGE_IDS[1],
          text: "",
          files: [
            messageFile(0, "report.pdf", "application/pdf", "file"),
            messageFile(1, "photo.jpg", "image/jpeg", "image"),
            messageFile(2, "clip.mp4", "video/mp4", "video"),
            messageFile(3, "song.mp3", "audio/mpeg", "audio"),
          ],
        }),
        message({ text: "With a file", files: [messageFile(4, "list.txt", "text/plain", "file")] }),
      ]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [withText, filesOnly] = await messageItems();
    if (withText === undefined || filesOnly === undefined)
      throw new Error("Expected two messages.");
    expect(within(withText).getByRole("link", { name: "list.txt" })).toBeVisible();
    expect(within(withText).getByText("With a file")).toBeVisible();

    const report = within(filesOnly).getByRole("link", { name: "report.pdf" });
    expect(report).toHaveAttribute("href", `${CHAT}/files/${fileIdOf(0)}`);
    expect(report).toHaveAttribute("download", "report.pdf");
    expect(report).toHaveAccessibleDescription("84 KB");
    // An image without copies is a chip that downloads.
    expect(within(filesOnly).getByRole("link", { name: "photo.jpg" })).toHaveAttribute(
      "download",
      "photo.jpg",
    );
    expect(filesOnly.querySelector("img")).toBeNull();

    const video = within(filesOnly).getByLabelText("clip.mp4");
    expect(video.tagName).toBe("VIDEO");
    expect(video).toHaveAttribute("controls");
    expect(video).toHaveAttribute("preload", "metadata");
    expect(video).toHaveAttribute("playsinline");
    const audio = within(filesOnly).getByLabelText("song.mp3");
    expect(audio.tagName).toBe("AUDIO");
    const downloads = within(filesOnly).getAllByRole("link", { name: "Download" });
    expect(downloads.map((link) => link.getAttribute("download"))).toEqual([
      "clip.mp4",
      "song.mp3",
    ]);
    // A message of files alone has no line of text.
    expect(messageText(filesOnly)).toBe(
      "report.pdf84 KBphoto.jpg84 KBclip.mp4Downloadsong.mp3Download",
    );

    // Media the browser can't play falls back to a chip that says so.
    fireEvent.error(video);
    const fallback = await within(filesOnly).findByRole("link", { name: "clip.mp4" });
    expect(fallback).toHaveAttribute("download", "clip.mp4");
    expect(
      within(fallback).getByText("This file can't play here. Download it instead."),
    ).toBeVisible();
  });

  it("shows an image's thumbnail, and a tap opens its display copy with a link to the original", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ files: [messageFile(0, "photo.jpg", "image/jpeg", "image", true)] }),
      ]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [item] = await messageItems();
    if (item === undefined) throw new Error("Expected a message.");
    const thumbnail = within(item).getByRole("img", { name: "photo.jpg" });
    expect(thumbnail).toHaveAttribute("src", `${CHAT}/files/${fileIdOf(0)}/thumbnail`);
    fireEvent.click(within(item).getByRole("button", { name: "Open photo.jpg" }));

    const viewer = await screen.findByRole("dialog", { name: "photo.jpg" });
    expect(within(viewer).getByRole("img", { name: "photo.jpg" })).toHaveAttribute(
      "src",
      `${CHAT}/files/${fileIdOf(0)}/display`,
    );
    const original = within(viewer).getByRole("link", { name: "Download original" });
    expect(original).toHaveAttribute("href", `${CHAT}/files/${fileIdOf(0)}`);
    expect(original).toHaveAttribute("download", "photo.jpg");
    fireEvent.click(within(viewer).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "photo.jpg" })).toBeNull();
  });

  it("quotes a message of files alone by its file's name, or how many files it has", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({
          id: MESSAGE_IDS[2],
          text: "Thanks",
          replyTo: {
            messageId: MESSAGE_IDS[0],
            authorId: ANNA,
            text: "",
            fileCount: 3,
            firstFileName: "a.pdf",
            link: null,
            deleted: false,
          },
        }),
        message({
          id: MESSAGE_IDS[1],
          text: "Nice",
          replyTo: {
            messageId: MESSAGE_IDS[0],
            authorId: ANNA,
            text: "",
            fileCount: 1,
            firstFileName: "menu.pdf",
            link: null,
            deleted: false,
          },
        }),
      ]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [one, three] = await messageItems();
    if (one === undefined || three === undefined) throw new Error("Expected two messages.");
    expect(
      within(one).getByRole("button", { name: "Go to the message from Anna" }),
    ).toHaveTextContent("Annamenu.pdf");
    expect(
      within(three).getByRole("button", { name: "Go to the message from Anna" }),
    ).toHaveTextContent("Anna3 files");
  });
});

describe("links in messages", () => {
  const pastaNight: ResolvedLink = {
    state: "available",
    module: "notes",
    itemId: "n1",
    title: "Pasta night",
    path: "/notes/n1",
  };
  const switchedOff: ResolvedLink = { state: "switched-off", module: "notes" };
  const notAvailable: ResolvedLink = { state: "not-available", module: "notes" };

  it("shows a message's link in its row: an available one links to its item, the others say why not", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ id: MESSAGE_IDS[2], text: "", link: notAvailable }),
        message({ id: MESSAGE_IDS[1], text: "Old one", link: switchedOff }),
        message({ authorId: ANNA, text: "", link: pastaNight }),
      ]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [own, off, gone] = await threeMessageItems();
    const link = within(own).getByRole("link", { name: /Pasta night/ });
    expect(link).toHaveAttribute("href", "/notes/n1");
    expect(link).toHaveTextContent("Notes");
    // The link is the card itself, shown directly above the text, with no wrapper of its own.
    expect(link.parentElement).not.toHaveClass("bg-card");
    expect(messageText(off)).toBe("Notes is switched offOld one");
    expect(within(off).queryByRole("link")).toBeNull();
    expect(within(gone).getByText("Not available")).toBeVisible();
    expect(within(gone).queryByRole("link")).toBeNull();
  });

  it("quotes a message of a link alone by the link's title, never as a link", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({
          id: MESSAGE_IDS[1],
          text: "Yum",
          replyTo: {
            messageId: MESSAGE_IDS[0],
            authorId: ANNA,
            text: "",
            fileCount: 0,
            firstFileName: null,
            link: pastaNight,
            deleted: false,
          },
        }),
      ]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const quote = await screen.findByRole("button", { name: "Go to the message from Anna" });
    expect(quote).toHaveTextContent("AnnaPasta night");
    expect(within(quote).queryByRole("link")).toBeNull();
  });

  it("names a pinned link by its label in the pinned bar, and shows the link under its pin in the drawer", async () => {
    const pinned = message({ text: "", link: switchedOff, pinned: { by: BEN, at: AT } });
    const linked = message({
      id: MESSAGE_IDS[1],
      text: "",
      link: pastaNight,
      pinned: { by: BEN, at: AT },
    });
    stubApi({
      ...platform(),
      ...opened(general(), () => [linked, pinned]),
      [`GET ${CONVERSATIONS}/${GENERAL_ID}`]: () => conversation({ pinnedCount: 2 }),
      [`GET ${CONVERSATIONS}/${GENERAL_ID}/pins`]: () => ({
        pins: [pinned, linked].map((pinnedMessage) => ({
          message: pinnedMessage,
          pinnedBy: BEN,
          pinnedAt: AT,
        })),
      }),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const bar = await screen.findByText("Notes is switched off", { selector: "p span" });
    expect(bar.closest("p")).toHaveTextContent("Ben Notes is switched off");

    await user.click(screen.getByRole("button", { name: "2 pinned" }));
    const drawer = screen.getByRole("dialog", { name: "Pinned messages" });
    const [offItem, linkedItem] = await within(drawer).findAllByRole("listitem");
    const goTo = within(linkedItem!).getByRole("button", { name: "BenPasta night" });
    expect(within(goTo).queryByRole("link")).toBeNull();
    expect(within(linkedItem!).getByRole("link", { name: /Pasta night/ })).toHaveAttribute(
      "href",
      "/notes/n1",
    );
    expect(
      within(offItem!).getByRole("button", { name: "BenNotes is switched off" }),
    ).toBeVisible();
    expect(within(offItem!).queryByRole("link")).toBeNull();
  });

  it("lets the member clear the text of their own message with a link", async () => {
    wideScreen();
    let current = message({
      authorId: ANNA,
      text: "For Friday",
      link: pastaNight,
      can: allowed({ edit: true }),
    });
    const calls = stubApi({
      ...platform(),
      ...opened(general(), () => [current]),
      [`PATCH ${CHAT}/messages/${MESSAGE_IDS[0]}`]: (call) => {
        current = { ...current, text: textBody.parse(call.body).text, editedAt: AT };
        return current;
      },
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    await user.clear(screen.getByRole("combobox", { name: "Edit the message" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.queryByText("For Friday")).toBeNull();
    });
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ text: "" });
    expect(screen.getByRole("link", { name: /Pasta night/ })).toBeVisible();
  });

  it("shows a link's new state once its module is switched off", async () => {
    let link: ResolvedLink = pastaNight;
    stubApi({ ...platform(), ...opened(general(), () => [message({ text: "", link })]) });
    const live = liveServer();
    renderApp(`/chat/${GENERAL_ID}`, surfaces, live.createClient);
    expect(await screen.findByRole("link", { name: /Pasta night/ })).toBeVisible();

    link = switchedOff;
    live.send({
      type: moduleSwitchedEvent.type,
      occurredAt: AT,
      sequence: 4,
      moduleKey: "notes",
      on: false,
    });

    expect(await screen.findByText("Notes is switched off")).toBeVisible();
    expect(screen.queryByRole("link", { name: /Pasta night/ })).toBeNull();
  });
});
