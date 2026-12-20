import {
  addCalendarCommentSchema,
  calendarCommentAddedEvent,
  calendarCommentDeletedEvent,
  mentionToken,
  type CalendarComment,
  type CalendarEvent,
  type Member,
  type Permission,
  type UpcomingBirthday,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eventCommentsQueryKey } from "./api/calendar.ts";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { surfaces } from "./surfaces.ts";
import { calendarSurface } from "./surfaces/calendar/calendar-surface.tsx";
import { renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const EVENT_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const COMMENT_ONE = "4fad8152-6071-4f90-a132-4d5e6f708192";
const COMMENT_TWO = "50be9263-7182-4a01-b243-5e6f708192a3";
const AT = "2026-12-12T10:00:00.000Z";
const LAST_YEAR = "2025-06-01T10:00:00.000Z";
const OCCURRENCE = "2026-12-17T10:00";

const member = (id: string, displayName: string, role: Member["role"]): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role,
  isAdmin: role === "parent",
  state: "active",
  colour: "green",
  customColour: null,
  avatarUrl: null,
  birthday: null,
});

const members: readonly Member[] = [member(ANNA, "Anna", "parent"), member(BEN, "Ben", "child")];

/** A dentist's appointment every Thursday, shown at its occurrence of 17 December 2026. */
const event = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: EVENT_ID,
  occurrence: OCCURRENCE,
  title: "Dentist",
  description: "",
  place: "",
  placeLink: null,
  category: "appointment",
  private: false,
  ownerId: ANNA,
  participants: [{ memberId: ANNA, displayName: "Anna", removed: false }],
  allDay: false,
  start: "2026-12-17T10:00",
  end: "2026-12-17T11:00",
  timeZone: "Europe/Warsaw",
  startsAt: "2026-12-17T09:00:00.000Z",
  endsAt: "2026-12-17T10:00:00.000Z",
  repeat: { unit: "week", interval: 1, weekdays: [4], ends: { kind: "never" } },
  changed: false,
  birthYear: null,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

const comment = (overrides: Partial<CalendarComment> = {}): CalendarComment => ({
  id: COMMENT_ONE,
  eventId: EVENT_ID,
  occurrence: null,
  authorId: ANNA,
  body: "Hello",
  createdAt: LAST_YEAR,
  ...overrides,
});

/** Ben, a Child, as the member signed in. */
const asBen = {
  id: BEN,
  username: "ben",
  displayName: "Ben",
  role: "child",
  isAdmin: false,
} as const;

const commentsUrl = `/api/v1/calendar/events/${EVENT_ID}/comments`;
const eventAddress = `/calendar/events/${EVENT_ID}?at=${OCCURRENCE}`;

/** The server's answers the event's screen needs, with its comments. */
function eventApi(
  comments: () => readonly CalendarComment[],
  {
    permission = "edit",
    signedIn = {},
    shown = event(),
  }: {
    permission?: Permission;
    signedIn?: Parameters<typeof signedInAs>[0];
    shown?: CalendarEvent;
  } = {},
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(signedIn),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "calendar", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/calendar/participants": () => ({
      participants: [
        { memberId: ANNA, displayName: "Anna" },
        { memberId: BEN, displayName: "Ben" },
      ],
    }),
    "GET /api/v1/calendar/occurrences": () => ({ occurrences: [] }),
    [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => shown,
    [`GET /api/v1/calendar/events/${EVENT_ID}/my-reminders`]: () => ({
      own: null,
      kind: "timed",
      effective: { source: "none", choices: [] },
    }),
    [`GET ${commentsUrl}`]: () => ({ comments: comments() }),
  };
}

/** The comments section, and its comments in the order shown. */
async function commentRows() {
  const section = await screen.findByRole("region", { name: "Comments" });
  const list = await within(section).findByRole("list");
  return within(list)
    .getAllByRole("listitem")
    .map((row) => within(row));
}

describe("an event's comments", () => {
  it("lists the shown occurrence's, oldest first, each mention as @Name", async () => {
    const calls = stubApi(
      eventApi(() => [
        comment({ body: `${mentionToken(BEN)} bring the card` }),
        comment({ id: COMMENT_TWO, authorId: BEN, body: "Got it" }),
      ]),
    );
    renderApp(eventAddress, [calendarSurface]);

    expect(await screen.findByRole("heading", { level: 2, name: "Comments" })).toBeVisible();
    const [first, second] = await commentRows();
    expect(first!.getByText("Anna")).toBeVisible();
    expect(first!.getByText("@Ben")).toBeVisible();
    expect(first!.getByText(/bring the card/)).toBeVisible();
    expect(second!.getByText("Ben")).toBeVisible();
    expect(second!.getByText("Got it")).toBeVisible();
    expect(calls.find((call) => call.path === commentsUrl)?.query.get("occurrence")).toBe(
      OCCURRENCE,
    );
  });

  it("sends a comment with a mention as its token on the shown occurrence, and lists it", async () => {
    let comments: CalendarComment[] = [];
    const calls = stubApi({
      ...eventApi(() => comments),
      [`POST ${commentsUrl}`]: (call) => {
        const { body } = addCalendarCommentSchema.parse(call.body);
        comments = [comment({ body })];
        return Response.json(comments[0], { status: 201 });
      },
    });
    const { user } = renderApp(eventAddress, [calendarSurface]);

    const box = await screen.findByRole("combobox", { name: "Comment" });
    await user.type(box, "@");
    // Everyone who may take part but the writer.
    expect(await screen.findByRole("option", { name: "Ben" })).toBeVisible();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await user.keyboard("{Enter}");
    await user.type(box, "bring the card");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(box).toHaveValue("");
    });
    const post = calls.find((call) => call.method === "POST");
    expect(post?.body).toEqual({ body: `${mentionToken(BEN)} bring the card` });
    expect(post?.query.get("occurrence")).toBe(OCCURRENCE);
    const [sent] = await commentRows();
    expect(sent!.getByText("@Ben")).toBeVisible();
  });

  it("offers nobody to mention on a private event", async () => {
    stubApi(eventApi(() => [], { shown: event({ private: true }) }));
    const { user } = renderApp(eventAddress, [calendarSurface]);
    const box = await screen.findByRole("combobox", { name: "Comment" });
    await user.type(box, "@");
    expect(box).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("lets a Child delete their own comment alone", async () => {
    stubApi(
      eventApi(() => [comment(), comment({ id: COMMENT_TWO, authorId: BEN, body: "Mine" })], {
        permission: "view",
        signedIn: asBen,
      }),
    );
    renderApp(eventAddress, [calendarSurface]);

    const [annas, bens] = await commentRows();
    expect(annas!.queryByRole("button", { name: "Delete comment" })).toBeNull();
    expect(bens!.getByRole("button", { name: "Delete comment" })).toBeVisible();
  });

  it("lets a Parent delete anyone's comment, once they confirm", async () => {
    let comments = [comment({ authorId: BEN, body: "Running late" })];
    const calls = stubApi({
      ...eventApi(() => comments, { signedIn: { isAdmin: false } }),
      [`DELETE ${commentsUrl}/${COMMENT_ONE}`]: () => {
        comments = [];
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp(eventAddress, [calendarSurface]);

    const [bens] = await commentRows();
    await user.click(bens!.getByRole("button", { name: "Delete comment" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Delete this comment?" })).getByRole(
        "button",
        { name: "Delete the comment" },
      ),
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(await screen.findByText("No comments yet.")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      `${commentsUrl}/${COMMENT_ONE}`,
    ]);
  });

  it("refetches the comments when the server says one was added", async () => {
    let callbacks: LiveUpdatesCallbacks | undefined;
    const createClient: LiveUpdatesClientFactory = (given) => {
      callbacks = given;
      return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
    };
    let comments: CalendarComment[] = [];
    stubApi(eventApi(() => comments));
    renderApp(eventAddress, [calendarSurface], createClient);
    expect(await screen.findByText("No comments yet.")).toBeVisible();

    comments = [comment({ body: "Fresh from another tab" })];
    act(() => {
      callbacks?.onEvent({
        type: calendarCommentAddedEvent.type,
        occurredAt: AT,
        sequence: 5,
        eventId: EVENT_ID,
        commentId: COMMENT_ONE,
      });
    });
    expect(await screen.findByText("Fresh from another tab")).toBeVisible();
  });
});

describe("a profile birthday", () => {
  it("opens its member's page, with no comments", async () => {
    const birthday: UpcomingBirthday = {
      source: "profile",
      id: `birthday-${BEN}`,
      memberId: BEN,
      displayName: "Ben",
      date: "2026-12-30",
      turns: 9,
    };
    const calls = stubApi({
      ...eventApi(() => []),
      "GET /api/v1/calendar/birthdays": () => ({ birthdays: [birthday] }),
    });
    const { user, router } = renderApp("/calendar?view=list", surfaces);

    // Under 1280px the card is folded above the calendar.
    await user.click(await screen.findByRole("button", { name: /^Upcoming birthdays/ }));
    const panel = screen.getByRole("list", { name: "Upcoming birthdays" });
    await user.click(within(panel).getByRole("link", { name: /^Ben/ }));
    expect(router.state.location.pathname).toBe(`/members/${BEN}`);
    expect(screen.queryByRole("region", { name: "Comments" })).toBeNull();
    expect(calls.some((call) => call.path.endsWith("/comments"))).toBe(false);
  });
});

describe("the live queries of comments", () => {
  const base = { occurredAt: AT, sequence: 4 };

  it.each([calendarCommentAddedEvent.type, calendarCommentDeletedEvent.type])(
    "%s refetches that event's comments alone, at every occurrence",
    (type) => {
      const queriesOf = calendarSurface.liveQueries?.[type];
      expect(queriesOf?.({ ...base, type, eventId: EVENT_ID, commentId: COMMENT_ONE })).toEqual([
        eventCommentsQueryKey(EVENT_ID),
      ]);
    },
  );
});
