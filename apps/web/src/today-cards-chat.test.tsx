import {
  messagePostedEvent,
  problemTypes,
  type ChatConversation,
  type LiveEvent,
  type Member,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { i18n } from "./shell/i18n.ts";
import { surfaces } from "./surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GENERAL_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const ROOM_ID = "4fad8152-6071-4f90-a132-4d5e6f708192";
const DIRECT_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const AT = "2026-12-12T10:00:00.000Z";
const CONVERSATIONS = "/api/v1/chat/conversations";

const member = (id: string, displayName: string): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role: "parent",
  isAdmin: false,
  state: "active",
  colour: "green",
  customColour: null,
  avatarUrl: null,
  birthday: null,
});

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

/** A last message, of text unless given others. */
const lastMessage = (
  overrides: Partial<NonNullable<ChatConversation["lastMessage"]>> = {},
): NonNullable<ChatConversation["lastMessage"]> => ({
  id: "83e1c596-a4b5-4d34-a576-8192a3b4c5d6",
  authorId: BEN,
  text: "Dinner at seven",
  fileCount: 0,
  link: null,
  createdAt: AT,
  ...overrides,
});

function platform(
  conversations: () => readonly ChatConversation[],
  session = signedInAs(),
): ApiRoutes {
  return {
    "GET /api/v1/session": () => session,
    "GET /api/v1/modules": () => ({
      modules: [{ key: "chat", on: true, requires: [], permission: "edit" }],
    }),
    "GET /api/v1/members": () => ({ members: [member(ANNA, "Anna"), member(BEN, "Ben")] }),
    [`GET ${CONVERSATIONS}`]: () => ({ conversations: conversations() }),
    "GET /api/v1/chat/unread-count": () => ({ count: 0 }),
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

describe("Chat's card on Today", () => {
  it("shows a loading state while the conversations load", async () => {
    stubApi({
      ...platform(() => []),
      [`GET ${CONVERSATIONS}`]: () => new Promise<never>(() => undefined),
    });
    renderApp("/", surfaces);

    expect(await screen.findByRole("status", { name: "Loading Unread messages" })).toBeVisible();
  });

  it("says everything is read when no conversation has unread messages", async () => {
    stubApi(platform(() => [conversation({ unreadCount: 0 })]));
    renderApp("/", surfaces);

    expect(await screen.findByText("You're all caught up")).toBeVisible();
  });

  it("shows an error, and its conversations once Try again works", async () => {
    let failing = true;
    stubApi({
      ...platform(() => [conversation({ unreadCount: 2, lastMessage: lastMessage() })]),
      [`GET ${CONVERSATIONS}`]: () =>
        failing
          ? problem(problemTypes.internalError, 500)
          : { conversations: [conversation({ unreadCount: 2, lastMessage: lastMessage() })] },
    });
    const { user } = renderApp("/", surfaces);

    expect(await screen.findByText("Unread messages couldn't be loaded.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("list", { name: "Unread messages" })).toBeVisible();
  });

  it("lists the conversations with unread messages, the newest first, each linking to it with its count and last message", async () => {
    stubApi(
      platform(() => [
        conversation({
          unreadCount: 3,
          lastMessageAt: "2026-12-12T09:00:00.000Z",
          lastMessage: lastMessage({ text: "Dinner at seven" }),
        }),
        conversation({
          id: ROOM_ID,
          kind: "family-room",
          name: "Holidays",
          unreadCount: 120,
          lastMessageAt: "2026-12-12T11:00:00.000Z",
          lastMessage: lastMessage({ text: "", fileCount: 2 }),
        }),
        conversation({
          id: DIRECT_ID,
          kind: "direct",
          memberIds: [ANNA, BEN],
          unreadCount: 1,
          lastMessageAt: "2026-12-11T09:00:00.000Z",
          lastMessage: lastMessage({ text: "Hello" }),
        }),
        conversation({
          id: "61cfa374-8293-4b12-9354-6f708192a3b4",
          kind: "family-room",
          name: "Read",
          unreadCount: 0,
        }),
      ]),
    );
    renderApp("/", surfaces);

    const list = await screen.findByRole("list", { name: "Unread messages" });
    const [holidays, general, ben] = within(list).getAllByRole("listitem");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(holidays!).getByRole("link")).toHaveAttribute("href", `/chat/${ROOM_ID}`);
    expect(holidays).toHaveTextContent("Holidays");
    expect(holidays).toHaveTextContent("2 files");
    expect(within(holidays!).getByText("99+")).toBeVisible();
    expect(within(holidays!).getByText("120 unread")).toHaveClass("sr-only");
    expect(within(general!).getByRole("link")).toHaveAttribute("href", `/chat/${GENERAL_ID}`);
    expect(general).toHaveTextContent("General");
    expect(general).toHaveTextContent("Dinner at seven");
    expect(within(general!).getByText("3")).toBeVisible();
    expect(within(ben!).getByRole("link")).toHaveAttribute("href", `/chat/${DIRECT_ID}`);
    expect(ben).toHaveTextContent("Ben");
    expect(ben).toHaveTextContent("Hello");
    expect(screen.queryByRole("link", { name: /Read/ })).toBeNull();
  });

  it("shows five and links to Chat for the rest", async () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      conversation({
        id: `70d0b485-93a4-4c23-a465-7f8091a2b3c${index}`,
        kind: "family-room",
        name: `Room ${index}`,
        unreadCount: 1,
        lastMessageAt: `2026-12-12T0${index}:00:00.000Z`,
      }),
    );
    stubApi(platform(() => many));
    renderApp("/", surfaces);

    const list = await screen.findByRole("list", { name: "Unread messages" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByRole("link", { name: /2 more/ })).toHaveAttribute("href", "/chat");
  });

  it("shows a conversation as unread once a message arrives in it", async () => {
    let unread = 0;
    stubApi(
      platform(() => [
        conversation({
          unreadCount: unread,
          lastMessage: unread === 0 ? null : lastMessage({ text: "Bring bread" }),
        }),
      ]),
    );
    const live = liveServer();
    renderApp("/", surfaces, live.createClient);
    await screen.findByText("You're all caught up");

    unread = 1;
    live.send({
      type: messagePostedEvent.type,
      occurredAt: AT,
      sequence: 4,
      conversationId: GENERAL_ID,
      messageId: "83e1c596-a4b5-4d34-a576-8192a3b4c5d6",
    });

    const list = await screen.findByRole("list", { name: "Unread messages" });
    await waitFor(() => {
      expect(list).toHaveTextContent("Bring bread");
    });
  });

  it("speaks Polish", async () => {
    stubApi(
      platform(
        () => [conversation({ unreadCount: 1, lastMessage: lastMessage() })],
        signedInAs({ language: "pl" }),
      ),
    );
    renderApp("/", surfaces);

    const list = await screen.findByRole("list", { name: "Nieprzeczytane wiadomości" });
    expect(within(list).getByText("1 nieprzeczytana wiadomość")).toHaveClass("sr-only");
  });
});
