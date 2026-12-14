import {
  chatEvents,
  conversationChangedEvent,
  conversationHiddenEvent,
  conversationShownEvent,
  messagePostedEvent,
  type ChatConversation,
  type ChatMessage,
  type LiveEvent,
  type Member,
  type Permission,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { conversationQueryKey, conversationsQueryKey, messagesQueryKey } from "./api/chat.ts";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { surfaces } from "./surfaces.ts";
import { chatSurface } from "./surfaces/chat/chat-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

beforeAll(() => {
  // jsdom lays nothing out, so it has no scrollIntoView; the conversation scrolls to its newest.
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  vi.unstubAllGlobals();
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

const nothing = { post: false, rename: false, delete: false, addMembers: false, leave: false };

const conversation = (overrides: Partial<ChatConversation> = {}): ChatConversation => ({
  id: GENERAL_ID,
  kind: "general",
  name: null,
  createdBy: null,
  createdAt: AT,
  lastMessageAt: null,
  memberIds: [],
  closed: false,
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

const message = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id: MESSAGE_IDS[0],
  conversationId: GENERAL_ID,
  authorId: BEN,
  text: "Dinner at seven",
  createdAt: AT,
  editedAt: null,
  deletedAt: null,
  can: { edit: false, delete: true },
  ...overrides,
});

/** A post's or an edit's body, as the server reads it. */
const textBody = z.strictObject({ text: z.string() });

/** The server's answers every screen needs, with the member's permission on the module. */
function platform(permission: Permission = "edit"): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({ modules: [{ key: "chat", on: true, permission }] }),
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
    "notes",
  ]);
  expect(surfaces).toContain(chatSurface);
  expect(chatSurface.navIcon).toBe("message-circle");
});

describe("the conversations screen", () => {
  it("lists General first, then the rest in the server's order, a direct message by the other member", async () => {
    stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}`]: () => ({
        conversations: [room(), general(), bensDirect(), cleosDirect()],
      }),
    });
    renderApp("/chat", surfaces);

    const list = await screen.findByRole("list", { name: "Chat" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    await waitFor(() => {
      expect(items.map((item) => item.textContent)).toEqual([
        "Everyone in the familyGeneral",
        "Family roomHolidays",
        "Direct messageBen",
        "Direct messageCleo (removed)",
      ]);
    });
    expect(within(items[0]!).getByRole("link")).toHaveAttribute("href", `/chat/${GENERAL_ID}`);
    expect(within(items[2]!).getByRole("link")).toHaveAttribute("href", `/chat/${BEN_DM_ID}`);
    expect(screen.queryByText(/^There is only General/)).toBeNull();
  });

  it("says when there is only General, and offers nothing new to a member who may only view", async () => {
    stubApi(platform("view"));
    renderApp("/chat", surfaces);

    expect(await screen.findByText("There is only General so far.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "New" })).toBeNull();
  });
});

describe("a new conversation", () => {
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

    await user.click(await screen.findByRole("button", { name: "New" }));
    await user.click(screen.getByRole("menuitem", { name: "Room" }));
    const dialog = screen.getByRole("dialog", { name: "New room" });
    const name = within(dialog).getByRole("textbox", { name: "Name" });
    expect(name).toHaveAttribute("maxLength", "80");

    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(within(dialog).getByText("Give the room a name.")).toBeVisible();

    await user.type(name, " Garden ");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Garden" })).toBeVisible();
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

    await user.click(await screen.findByRole("button", { name: "New" }));
    await user.click(screen.getByRole("menuitem", { name: "Private room" }));
    const dialog = screen.getByRole("dialog", { name: "New private room" });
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

    expect(await screen.findByRole("heading", { level: 1, name: "Surprise" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/chat/${PRIVATE_ID}`);
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Surprise",
      memberIds: [BEN],
    });
  });

  it("opens the direct message with the member picked", async () => {
    const calls = stubApi({
      ...platform(),
      [`POST ${CHAT}/direct-messages`]: () => bensDirect(),
      ...opened(bensDirect()),
    });
    const { user, router } = renderApp("/chat", surfaces);

    await user.click(await screen.findByRole("button", { name: "New" }));
    await user.click(screen.getByRole("menuitem", { name: "Direct message" }));
    const dialog = screen.getByRole("dialog", { name: "New direct message" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "With" }), "Ben");
    await user.click(within(dialog).getByRole("button", { name: "Open" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Ben" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/chat/${BEN_DM_ID}`);
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ memberId: BEN });
  });
});

describe("a conversation", () => {
  it("shows the member's own messages on the right, others' with their avatar and name, edited and deleted ones marked", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({
          id: MESSAGE_IDS[2],
          authorId: ANNA,
          text: "On my way",
          editedAt: AT,
          can: { edit: true, delete: true },
        }),
        message({
          id: MESSAGE_IDS[1],
          deletedAt: AT,
          text: "",
          can: { edit: false, delete: false },
        }),
        message(),
      ]),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "General" })).toBeVisible();
    const items = await threeMessageItems();
    expect(items.map((item) => item.querySelector("p")?.textContent)).toEqual([
      "Dinner at seven",
      "Message deleted",
      "On my way",
    ]);

    const [bens, deleted, own] = items;
    expect(within(bens).getByRole("img", { name: "Ben" })).toBeVisible();
    expect(within(bens).getByText("Ben").tagName).toBe("STRONG");
    expect(within(bens).getByText("Dinner at seven")).toHaveClass("bg-surface");
    expect(within(own).getByText("On my way")).toHaveClass("bg-accent-fill");
    expect(within(own).queryByRole("img")).toBeNull();
    expect(within(own).getByText("edited")).toBeVisible();
    expect(within(deleted).getByText("Message deleted")).toHaveClass("text-fg-3");
    expect(within(deleted).queryByRole("button", { name: "Message actions" })).toBeNull();
  });

  it("offers each message's actions by its flags", async () => {
    stubApi({
      ...platform(),
      ...opened(general(), () => [
        message({ id: MESSAGE_IDS[2], authorId: ANNA, can: { edit: true, delete: true } }),
        message({ id: MESSAGE_IDS[1], can: { edit: false, delete: false } }),
        message(),
      ]),
    });
    const { user } = renderApp(`/chat/${GENERAL_ID}`, surfaces);

    await screen.findByRole("heading", { level: 1, name: "General" });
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

    const box = await screen.findByRole("textbox", { name: "Message" });
    expect(box).toHaveAttribute("maxLength", "4000");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await user.type(box, "See you{Shift>}{Enter}{/Shift}soon");
    expect(box).toHaveValue("See you\nsoon");
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.keyboard("{Enter}");

    expect(await screen.findByText(/^See you/)).toHaveClass("bg-accent-fill");
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ text: "See you\nsoon" });
    expect(box).toHaveValue("");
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
      expect((await messageItems()).map((item) => item.querySelector("p")?.textContent)).toEqual([
        "Earlier",
        "Dinner at seven",
      ]);
    });
    expect(screen.queryByRole("button", { name: "Load older messages" })).toBeNull();
    expect(calls.filter((call) => call.path.endsWith("/messages"))).toHaveLength(2);
  });

  it("edits the member's own message in place", async () => {
    let current = message({ authorId: ANNA, can: { edit: true, delete: true } });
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
    const box = screen.getByRole("textbox", { name: "Edit the message" });
    expect(box).toHaveValue("Dinner at seven");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "Edit the message" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Message actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    await user.clear(screen.getByRole("textbox", { name: "Edit the message" }));
    await user.type(screen.getByRole("textbox", { name: "Edit the message" }), "Dinner at eight");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Dinner at eight")).toBeVisible();
    expect(screen.getByText("edited")).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      text: "Dinner at eight",
    });
  });

  it("deletes a message once confirmed", async () => {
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

  it("takes no new messages in a direct message whose other member was removed", async () => {
    stubApi({ ...platform(), ...opened(cleosDirect(), () => [message({ authorId: GONE })]) });
    renderApp(`/chat/${CLEO_DM_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Cleo (removed)" })).toBeVisible();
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

    expect(await screen.findByRole("heading", { level: 1, name: "General" })).toBeVisible();
    expect(await screen.findByText("No messages yet.")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Conversation actions" })).toBeNull();
  });

  it("says when it is no longer available", async () => {
    stubApi(platform());
    renderApp(`/chat/${ROOM_ID}`, surfaces);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "This conversation is no longer available",
      }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "All conversations" })).toHaveAttribute(
      "href",
      "/chat",
    );
  });
});

describe("a conversation's actions", () => {
  it("are offered by its flags: a room's creator renames and deletes it", async () => {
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

    expect(await screen.findByRole("heading", { level: 1, name: "Summer" })).toBeVisible();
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
    await screen.findByRole("heading", { level: 1, name: "Surprise" });

    shown = false;
    live.send({
      type: conversationHiddenEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: PRIVATE_ID,
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "This conversation is no longer available",
      }),
    ).toBeVisible();
  });
});

describe("the surface's live queries", () => {
  const conversationEventTypes: readonly string[] = [
    conversationShownEvent,
    conversationChangedEvent,
    conversationHiddenEvent,
  ].map((definition) => definition.type);
  const messageEventTypes = chatEvents
    .map((definition) => definition.type)
    .filter((type) => !conversationEventTypes.includes(type));

  it.each(conversationEventTypes)(
    "%s makes the conversations and that conversation out of date",
    (type) => {
      const queriesOf = chatSurface.liveQueries?.[type];
      expect(queriesOf?.({ type, occurredAt: AT, sequence: 4, conversationId: ROOM_ID })).toEqual([
        conversationsQueryKey,
        conversationQueryKey(ROOM_ID),
      ]);
      expect(conversationsQueryKey).toEqual(["chat", "conversations"]);
      expect(conversationQueryKey(ROOM_ID)).toEqual(["chat", "conversation", ROOM_ID]);
    },
  );

  it.each(messageEventTypes)(
    "%s makes the conversations and that conversation's messages out of date",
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
      ).toEqual([conversationsQueryKey, messagesQueryKey(ROOM_ID)]);
      expect(messagesQueryKey(ROOM_ID)).toEqual(["chat", "messages", ROOM_ID]);
    },
  );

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
    ).toEqual([conversationQueryKey(ROOM_ID), messagesQueryKey(ROOM_ID)]);
  });
});
