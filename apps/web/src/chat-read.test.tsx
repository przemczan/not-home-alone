import {
  messagePostedEvent,
  readPositionChangedEvent,
  type ChatConversation,
  type ChatMessage,
  type ChatReadPosition,
  type LiveEvent,
  type Member,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { surfaces } from "./surfaces.ts";
import { renderApp, signedInAs, stubApi, type ApiCall, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GONE = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const DORA = "c725a9da-e8f9-4178-a9ba-c5d6e7f8091a";
const ELI = "d836baeb-f90a-4289-bacb-d6e7f8091a2b";
const FAY = "e947cbfc-0a1b-439a-8bdc-e7f8091a2b3c";
const GUS = "fa58dc0d-1b2c-44ab-9ced-f8091a2b3c4d";
const GENERAL_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const ROOM_ID = "4fad8152-6071-4f90-a132-4d5e6f708192";
const MESSAGE_IDS = [
  "83e1c596-a4b5-4d34-a576-8192a3b4c5d6",
  "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7",
  "a503e7b8-c6d7-4f56-8798-a3b4c5d6e7f8",
] as const;
const AT = "2026-12-12T10:00:00.000Z";
const CHAT = "/api/v1/chat";
const CONVERSATIONS = `${CHAT}/conversations`;
const GENERAL = `${CONVERSATIONS}/${GENERAL_ID}`;

const member = (id: string, displayName: string, overrides: Partial<Member> = {}): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role: "child",
  isAdmin: false,
  state: "active",
  colour: "green",
  customColour: null,
  avatarUrl: null,
  birthday: null,
  ...overrides,
});

const members: readonly Member[] = [
  member(ANNA, "Anna", { role: "parent", isAdmin: true, colour: "orange" }),
  member(BEN, "Ben"),
  member(GONE, "Cleo", { username: `removed:${GONE}`, state: "removed", colour: "blue" }),
  member(DORA, "Dora"),
  member(ELI, "Eli"),
  member(FAY, "Fay"),
  member(GUS, "Gus"),
];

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
  can: { post: true, rename: false, delete: false, addMembers: false, leave: false },
  ...overrides,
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
  can: { edit: false, delete: false, reply: false, react: false, pin: false },
  ...overrides,
});

const position = (memberId: string, messageId: string, minute = 0): ChatReadPosition => ({
  memberId,
  messageId,
  readAt: `2026-12-12T10:${String(minute).padStart(2, "0")}:00.000Z`,
});

/** The server's answers every screen needs. */
function platform(): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "chat", on: true, requires: [], permission: "edit" }],
    }),
    "GET /api/v1/members": () => ({ members }),
    [`GET ${CONVERSATIONS}`]: () => ({ conversations: [conversation()] }),
    [`GET ${CHAT}/unread-count`]: () => ({ count: 0 }),
  };
}

const markBody = z.strictObject({ messageId: z.uuid() });

/**
 * General with its messages, given newest first as the server does, and its read positions; a
 * read moves the member's position as the server would.
 */
function general(
  shown: () => ChatConversation,
  messages: () => readonly ChatMessage[],
  positions: () => readonly ChatReadPosition[] = () => [],
): ApiRoutes {
  return {
    [`GET ${GENERAL}`]: shown,
    [`GET ${GENERAL}/messages`]: () => ({ messages: messages(), nextCursor: null }),
    [`GET ${GENERAL}/read-positions`]: () => ({ readPositions: positions() }),
    [`PUT ${GENERAL}/read`]: (call) => ({
      lastReadMessageId: markBody.parse(call.body).messageId,
      unreadCount: 0,
    }),
  };
}

/** The messages read, by the PUTs the page sent. */
const reads = (calls: readonly ApiCall[]) =>
  calls
    .filter((call) => call.method === "PUT" && call.path === `${GENERAL}/read`)
    .map((call) => markBody.parse(call.body).messageId);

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

/** Shows the page as visible, or hidden, telling it so as the browser does. */
function pageShows(visibility: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

/** The messages shown, each a list item, in order. */
async function messageItems(): Promise<HTMLElement[]> {
  const day = await screen.findByRole("region", { name: "Saturday, December 12, 2026" });
  return within(day).getAllByRole("listitem");
}

describe("unread counts", () => {
  it("shows a room's unread count on its row in the list, its name in bold, 99+ above 99", async () => {
    stubApi({
      ...platform(),
      [`GET ${CONVERSATIONS}`]: () => ({
        conversations: [
          conversation({ unreadCount: 3 }),
          conversation({ id: ROOM_ID, kind: "family-room", name: "Holidays", unreadCount: 120 }),
          conversation({
            id: "50be9263-7182-4a01-b243-5e6f708192a3",
            kind: "family-room",
            name: "Read",
          }),
        ],
      }),
    });
    renderApp("/chat", surfaces);

    const list = await screen.findByRole("navigation", { name: "Chat" });
    const rooms = await within(list).findByRole("region", { name: "Rooms" });
    const [first, second, third] = within(rooms).getAllByRole("link");
    expect(first).toHaveAccessibleName(/^Everyone in the family\s*General\s*3 unread$/);
    expect(within(first!).getByText("General")).toHaveClass("font-semibold");
    expect(second).toHaveAccessibleName(/^Family room\s*Holidays\s*120 unread$/);
    expect(within(second!).getByText("99+")).toBeVisible();
    expect(third).toHaveAccessibleName(/^Family room\s*Read$/);
    expect(within(third!).getByText("Read")).toHaveClass("font-medium");
  });

  it("shows the member's unread messages on the Chat navigation entry, refetched as messages arrive", async () => {
    let count = 4;
    stubApi({ ...platform(), [`GET ${CHAT}/unread-count`]: () => ({ count }) });
    const live = liveServer();
    renderApp("/", surfaces, live.createClient);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(await within(nav).findByRole("link", { name: /^Chat\s*4 unread$/ })).toBeVisible();

    count = 5;
    live.send({
      type: messagePostedEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: GENERAL_ID,
      messageId: MESSAGE_IDS[1],
    });
    expect(await within(nav).findByRole("link", { name: /^Chat\s*5 unread$/ })).toBeVisible();
  });
});

describe("the New messages line", () => {
  it("goes above the first message unread as the page opened, and stays once read", async () => {
    pageShows("visible");
    let shown = conversation({
      unreadCount: 2,
      lastReadMessageId: MESSAGE_IDS[0],
      firstUnreadMessageId: MESSAGE_IDS[1],
    });
    const calls = stubApi({
      ...platform(),
      ...general(
        () => shown,
        () => [
          message({ id: MESSAGE_IDS[2], text: "Bring bread" }),
          message({ id: MESSAGE_IDS[1], text: "On my way" }),
          message(),
        ],
      ),
    });
    const live = liveServer();
    renderApp(`/chat/${GENERAL_ID}`, surfaces, live.createClient);

    const [read, firstUnread] = await messageItems();
    const line = screen.getByRole("separator", { name: "New messages" });
    expect(line).toBeVisible();
    expect(read).toHaveTextContent("Dinner at seven");
    expect(firstUnread).toHaveTextContent("On my way");
    expect(read!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      line.compareDocumentPosition(firstUnread!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole("separator", { name: "New messages" })).toHaveLength(1);

    await waitFor(() => {
      expect(reads(calls)).toEqual([MESSAGE_IDS[2]]);
    });
    // The conversation, read again, has nothing unread now; the line stays until the page closes.
    shown = {
      ...shown,
      unreadCount: 0,
      lastReadMessageId: MESSAGE_IDS[2],
      firstUnreadMessageId: null,
    };
    const conversationReads = () =>
      calls.filter((call) => call.method === "GET" && call.path === GENERAL).length;
    const before = conversationReads();
    live.send({
      type: readPositionChangedEvent.type,
      occurredAt: AT,
      sequence: 5,
      conversationId: GENERAL_ID,
      memberId: ANNA,
    });
    await waitFor(() => {
      expect(conversationReads()).toBe(before + 1);
    });
    expect(screen.getByRole("separator", { name: "New messages" })).toBeVisible();
  });

  it("isn't there with nothing unread", async () => {
    pageShows("visible");
    stubApi({
      ...platform(),
      ...general(
        () => conversation({ lastReadMessageId: MESSAGE_IDS[0] }),
        () => [message()],
      ),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    expect(await screen.findByText("Dinner at seven")).toBeVisible();
    expect(screen.queryByRole("separator", { name: "New messages" })).toBeNull();
  });
});

describe("Seen by", () => {
  it("shows who read up to a message under it, at most 4 then +N, leaving out the member, its author and those removed", async () => {
    stubApi({
      ...platform(),
      ...general(
        () => conversation({ lastReadMessageId: MESSAGE_IDS[1] }),
        () => [message({ id: MESSAGE_IDS[1], text: "On my way" }), message({ authorId: ANNA })],
        () => [
          position(GUS, MESSAGE_IDS[0], 5),
          position(DORA, MESSAGE_IDS[0], 2),
          position(GONE, MESSAGE_IDS[0], 3),
          position(ELI, MESSAGE_IDS[0], 3),
          position(FAY, MESSAGE_IDS[0], 4),
          position(ANNA, MESSAGE_IDS[1], 6),
          position(BEN, MESSAGE_IDS[1], 7),
        ],
      ),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const [own, bens] = await messageItems();
    const seen = await within(own!).findByRole("img", {
      name: "Seen by Dora, Eli, Fay, Gus",
    });
    expect(seen.textContent).toBe("DEFG");

    // Ben's own message, read by Ben and the member: nobody else to show.
    await waitFor(() => {
      expect(within(bens!).queryByRole("img", { name: /^Seen by/ })).toBeNull();
    });
  });

  it("shows +N past 4 members", async () => {
    stubApi({
      ...platform(),
      ...general(
        () => conversation({ lastReadMessageId: MESSAGE_IDS[0] }),
        () => [message({ authorId: ANNA })],
        () => [BEN, DORA, ELI, FAY, GUS].map((id, index) => position(id, MESSAGE_IDS[0], index)),
      ),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    const seen = await screen.findByRole("img", { name: "Seen by Ben, Dora, Eli, Fay, Gus" });
    expect(seen.textContent).toBe("BDEF+1");
  });

  it("is read again when a member's read position moves", async () => {
    let positions: ChatReadPosition[] = [];
    const calls = stubApi({
      ...platform(),
      ...general(
        () => conversation({ lastReadMessageId: MESSAGE_IDS[0] }),
        () => [message({ authorId: ANNA })],
        () => positions,
      ),
    });
    const live = liveServer();
    renderApp(`/chat/${GENERAL_ID}`, surfaces, live.createClient);
    await screen.findByText("Dinner at seven");
    const readPositionReads = () =>
      calls.filter((call) => call.path === `${GENERAL}/read-positions`).length;
    await waitFor(() => {
      expect(readPositionReads()).toBe(1);
    });

    positions = [position(BEN, MESSAGE_IDS[0])];
    live.send({
      type: readPositionChangedEvent.type,
      occurredAt: AT,
      sequence: 5,
      conversationId: GENERAL_ID,
      memberId: BEN,
    });

    expect(await screen.findByRole("img", { name: "Seen by Ben" })).toBeVisible();
    expect(readPositionReads()).toBe(2);
  });
});

describe("marking read", () => {
  it("reads up to the newest message on open and as each arrives, once each", async () => {
    pageShows("visible");
    let current: ChatMessage[] = [message({ id: MESSAGE_IDS[1], text: "On my way" }), message()];
    const calls = stubApi({
      ...platform(),
      ...general(
        () => conversation({ lastReadMessageId: MESSAGE_IDS[0], unreadCount: 1 }),
        () => current,
      ),
    });
    const live = liveServer();
    renderApp(`/chat/${GENERAL_ID}`, surfaces, live.createClient);

    await waitFor(() => {
      expect(reads(calls)).toEqual([MESSAGE_IDS[1]]);
    });

    current = [message({ id: MESSAGE_IDS[2], text: "Bring bread" }), ...current];
    live.send({
      type: messagePostedEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: GENERAL_ID,
      messageId: MESSAGE_IDS[2],
    });

    expect(await screen.findByText("Bring bread")).toBeVisible();
    await waitFor(() => {
      expect(reads(calls)).toEqual([MESSAGE_IDS[1], MESSAGE_IDS[2]]);
    });
    // Read positions and the conversation refetch; nothing new to read, nothing sent again.
    live.send({
      type: readPositionChangedEvent.type,
      occurredAt: AT,
      sequence: 5,
      conversationId: GENERAL_ID,
      memberId: ANNA,
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(reads(calls)).toEqual([MESSAGE_IDS[1], MESSAGE_IDS[2]]);
  });

  it("sends nothing when the member already read the newest message", async () => {
    pageShows("visible");
    const calls = stubApi({
      ...platform(),
      ...general(
        () => conversation({ lastReadMessageId: MESSAGE_IDS[0] }),
        () => [message()],
      ),
    });
    renderApp(`/chat/${GENERAL_ID}`, surfaces);

    expect(await screen.findByText("Dinner at seven")).toBeVisible();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(reads(calls)).toEqual([]);
  });

  it("reads only while the page shows, then as soon as it shows again", async () => {
    pageShows("hidden");
    let current: ChatMessage[] = [message()];
    const calls = stubApi({
      ...platform(),
      ...general(
        () => conversation({ unreadCount: 1, firstUnreadMessageId: MESSAGE_IDS[0] }),
        () => current,
      ),
    });
    const live = liveServer();
    renderApp(`/chat/${GENERAL_ID}`, surfaces, live.createClient);
    expect(await screen.findByText("Dinner at seven")).toBeVisible();

    current = [message({ id: MESSAGE_IDS[1], text: "Bring bread" }), ...current];
    live.send({
      type: messagePostedEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: GENERAL_ID,
      messageId: MESSAGE_IDS[1],
    });
    expect(await screen.findByText("Bring bread")).toBeVisible();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(reads(calls)).toEqual([]);

    pageShows("visible");
    await waitFor(() => {
      expect(reads(calls)).toEqual([MESSAGE_IDS[1]]);
    });
  });
});
