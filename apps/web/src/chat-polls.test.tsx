import {
  pollVoteSchema,
  problemTypes,
  type ChatConversation,
  type ChatMessage,
  type ChatPoll,
  type Member,
  type Permission,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { surfaces } from "./surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GENERAL_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const POLL_ID = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
const FIRST = "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7";
const SECOND = "a503e7b8-c6d7-4f56-8798-a3b4c5d6e7f8";
const AT = "2026-12-12T10:00:00.000Z";
const CONVERSATION = `/api/v1/chat/conversations/${GENERAL_ID}`;
const VOTE = `/api/v1/chat/messages/${POLL_ID}/poll/vote`;

const member = (id: string, displayName: string): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role: "parent",
  isAdmin: false,
  state: "active",
  colour: "orange",
  customColour: null,
  avatarUrl: null,
  birthday: null,
});

const general: ChatConversation = {
  id: GENERAL_ID,
  kind: "general",
  name: null,
  createdBy: null,
  createdAt: AT,
  lastMessageAt: AT,
  lastMessage: null,
  memberIds: [],
  closed: false,
  pinnedCount: 0,
  unreadCount: 0,
  lastReadMessageId: POLL_ID,
  firstUnreadMessageId: null,
  can: { post: true, rename: false, delete: false, addMembers: false, leave: false },
};

const dinner: ChatPoll = {
  kind: "text",
  several: false,
  options: [
    { id: FIRST, value: "Pizza", memberIds: [BEN] },
    { id: SECOND, value: "Sushi", memberIds: [] },
  ],
  closed: null,
  can: { vote: true, close: false },
};

/** A closed poll about dates in 2027, its options with the given voters. */
const closedDates = (first: string[], second: string[]): ChatPoll => ({
  kind: "days-with-times",
  several: true,
  options: [
    { id: FIRST, value: "2027-02-19T19:00", memberIds: first },
    { id: SECOND, value: "2027-02-20T18:00", memberIds: second },
  ],
  closed: { by: BEN, at: AT },
  can: { vote: false, close: false },
});

const asked = (text: string, poll: ChatPoll): ChatMessage => ({
  id: POLL_ID,
  conversationId: GENERAL_ID,
  authorId: BEN,
  text,
  files: [],
  link: null,
  createdAt: AT,
  editedAt: null,
  deletedAt: null,
  replyTo: null,
  mentionIds: [],
  reactions: [],
  pinned: null,
  poll,
  can: { edit: false, delete: false, reply: false, react: false, pin: false },
});

/** General open on Anna's screen, with Ben's messages; `calendar` is her permission on it. */
function openGeneral(
  messages: () => readonly ChatMessage[],
  { calendar, routes = {} }: { calendar?: Permission; routes?: ApiRoutes } = {},
) {
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [
        { key: "chat", on: true, requires: [], permission: "edit" },
        { key: "calendar", on: true, requires: [], permission: calendar ?? "none" },
      ],
    }),
    "GET /api/v1/members": () => ({ members: [member(ANNA, "Anna"), member(BEN, "Ben")] }),
    "GET /api/v1/chat/conversations": () => ({ conversations: [general] }),
    [`GET ${CONVERSATION}`]: () => general,
    [`GET ${CONVERSATION}/messages`]: () => ({ messages: messages(), nextCursor: null }),
    "GET /api/v1/calendar/occurrences": () => ({ occurrences: [] }),
    "GET /api/v1/calendar/participants": () => ({ participants: [] }),
    ...routes,
  });
  return { calls, ...renderApp(`/chat/${GENERAL_ID}`, surfaces) };
}

describe("voting in a poll", () => {
  it("shows the vote at once with who voted, moves it, and takes it back", async () => {
    // The server's poll, which every vote changes.
    let poll = dinner;
    const { calls, user } = openGeneral(() => [asked("Dinner?", poll)], {
      routes: {
        [`PUT ${VOTE}`]: ({ body }) => {
          const { optionIds } = pollVoteSchema.parse(body);
          poll = {
            ...poll,
            options: poll.options.map((option) => ({
              ...option,
              memberIds: [
                ...option.memberIds.filter((id) => id !== ANNA),
                ...(optionIds.includes(option.id) ? [ANNA] : []),
              ],
            })),
          };
          return new Response(null, { status: 204 });
        },
      },
    });

    const card = await screen.findByRole("group", { name: "Dinner?" });
    await user.click(within(card).getByRole("button", { name: "Pizza, 1 vote: Ben" }));
    const pizza = await within(card).findByRole("button", { name: "Pizza, 2 votes: You, Ben" });
    expect(pizza).toHaveAttribute("aria-pressed", "true");
    await user.click(within(card).getByRole("button", { name: "Sushi, 0 votes" }));
    await user.click(await within(card).findByRole("button", { name: "Sushi, 1 vote: You" }));
    await within(card).findByRole("button", { name: "Sushi, 0 votes" });

    await waitFor(() => {
      const votes = calls.filter((call) => call.method === "PUT" && call.path === VOTE);
      expect(votes.map((call) => call.body)).toEqual([
        { optionIds: [FIRST] },
        { optionIds: [SECOND] },
        { optionIds: [] },
      ]);
    });
  });

  it("puts the vote back and says why when the poll was closed meanwhile", async () => {
    const { user } = openGeneral(() => [asked("Dinner?", dinner)], {
      routes: { [`PUT ${VOTE}`]: () => problem(problemTypes.pollClosed, 409) },
    });
    await user.click(await screen.findByRole("button", { name: "Sushi, 0 votes" }));
    expect(
      await screen.findByText("This poll was closed, so your vote wasn't saved."),
    ).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Sushi, 0 votes" })).toBeInTheDocument();
  });
});

it("posts a poll from the composer, once it has a question and two options", async () => {
  const { calls, user } = openGeneral(() => [], {
    routes: {
      [`POST ${CONVERSATION}/messages`]: () =>
        Response.json(asked("Dinner?", dinner), { status: 201 }),
    },
  });
  await user.click(await screen.findByRole("button", { name: "New poll" }));
  const dialog = await screen.findByRole("dialog", { name: "New poll" });
  await user.click(within(dialog).getByRole("button", { name: "Send the poll" }));
  expect(within(dialog).getByText("Write a question.")).toBeInTheDocument();
  expect(within(dialog).getByText("Write at least two options.")).toBeInTheDocument();
  const question = within(dialog).getByRole("textbox", { name: "Question" });
  expect(question).toHaveFocus();

  await user.type(question, "Dinner?");
  // Enter goes on to the next option, and adds one after the last.
  await user.type(
    within(dialog).getByRole("textbox", { name: "Option 1" }),
    "Pizza{Enter}Sushi{Enter}Soup",
  );
  await user.click(within(dialog).getByRole("button", { name: "Send the poll" }));
  await waitFor(() => {
    expect(dialog).not.toBeInTheDocument();
  });
  const posts = calls.filter((call) => call.method === "POST" && call.path.endsWith("/messages"));
  expect(posts.map((call) => call.body)).toEqual([
    {
      text: "Dinner?",
      poll: { kind: "text", several: false, options: ["Pizza", "Sushi", "Soup"] },
    },
  ]);
});

describe("making an event of a closed date poll", () => {
  it("opens the new event form with the date picked on a tie, and the question only as its title", async () => {
    const { router, user } = openGeneral(() => [asked("Film night?", closedDates([ANNA], [BEN]))], {
      calendar: "edit",
    });
    await user.click(await screen.findByRole("button", { name: "Make an event" }));
    await user.click(await screen.findByRole("menuitem", { name: /Feb 20/u }));

    const title = await screen.findByRole("textbox", { name: /^Title/u });
    expect(title).toHaveValue("Film night?");
    expect(screen.getByLabelText("Start date")).toHaveValue("2027-02-20");
    expect(screen.getByLabelText("Start time")).toHaveValue("18:00");
    expect(decodeURIComponent(router.state.location.href)).not.toContain("Film");
  });

  it("isn't offered to a member who may only view the calendar", async () => {
    openGeneral(() => [asked("Film night?", closedDates([ANNA], []))], { calendar: "view" });
    expect(await screen.findByText("Poll closed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Make an event" })).not.toBeInTheDocument();
  });
});
