import {
  setCalendarFeedLinkSchema,
  type CalendarFeedLink,
  type MadeCalendarFeedLink,
  type MemberCalendarFeedLink,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calendarSurface } from "./surfaces/calendar/calendar-surface.tsx";
import { renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const BERT = "5a1e0d33-6b7c-4d8e-9f01-2a3b4c5d6e7f";
const linkUrl = "/api/v1/calendar/feed-link";
const linksUrl = "/api/v1/calendar/feed-links";
const FEED = "https://home.example/api/v1/calendar/feed/abcdefghijkl_secret";

afterEach(() => {
  vi.unstubAllGlobals();
});

const made = (overrides: Partial<MadeCalendarFeedLink> = {}): MadeCalendarFeedLink => ({
  url: FEED,
  webcalUrl: FEED.replace("https://", "webcal://"),
  onlyTakingPart: false,
  createdAt: "2026-12-14T09:30:00.000Z",
  ...overrides,
});

const existing = (overrides: Partial<CalendarFeedLink> = {}): CalendarFeedLink => ({
  onlyTakingPart: false,
  createdAt: "2026-12-10T09:30:00.000Z",
  lastFetchedAt: null,
  ...overrides,
});

/** The server's answers every screen needs; the member is an admin unless told otherwise. */
const platform = (isAdmin = true): ApiRoutes => ({
  "GET /api/v1/session": () => signedInAs({ isAdmin }),
  "GET /api/v1/modules": () => ({ modules: [{ key: "calendar", on: true, permission: "edit" }] }),
  "GET /api/v1/members": () => ({ members: [] }),
});

function open() {
  return renderApp("/calendar/settings", [calendarSurface]);
}

async function section(): Promise<HTMLElement> {
  return screen.findByRole("region", { name: "Phone calendar" });
}

const memberLink = (overrides: Partial<MemberCalendarFeedLink> = {}): MemberCalendarFeedLink => ({
  memberId: BERT,
  displayName: "Bert",
  createdAt: "2026-12-01T09:30:00.000Z",
  lastFetchedAt: null,
  ...overrides,
});

describe("Calendar › Phone calendar", () => {
  it("makes a link, shows its address once, and later shows when it was made", async () => {
    let link: CalendarFeedLink | null = null;
    const calls = stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link }),
      [`POST ${linkUrl}`]: () => {
        link = existing({ createdAt: "2026-12-14T09:30:00.000Z" });
        return Response.json(made(), { status: 201 });
      },
    });
    const { user } = open();

    const card = await section();
    expect(await within(card).findByText(/Anyone with the link sees your events/)).toBeVisible();
    await user.click(within(card).getByRole("switch", { name: "Only events I take part in" }));
    await user.click(within(card).getByRole("button", { name: "Make link" }));

    expect(await within(card).findByText(FEED)).toBeVisible();
    expect(calls.find((call) => call.method === "POST" && call.path === linkUrl)?.body).toEqual({
      onlyTakingPart: true,
    });
    expect(within(card).getByRole("button", { name: "Copy" })).toBeVisible();
    expect(within(card).getByText(/You won't see it again/)).toBeVisible();
    expect(within(card).getByRole("link", { name: "Add to calendar" })).toHaveAttribute(
      "href",
      made().webcalUrl,
    );

    await user.click(within(card).getByRole("button", { name: "Done" }));
    expect(await within(card).findByText(/Made on .*, never fetched/)).toBeVisible();
    expect(within(card).queryByText(FEED)).toBeNull();
  });

  it("shows when an existing link was made and last fetched, without its address", async () => {
    stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({
        link: existing({ lastFetchedAt: "2026-12-13T10:00:00.000Z" }),
      }),
    });
    open();

    const card = await section();
    expect(await within(card).findByText(/Made on .*, last fetched /)).toBeVisible();
    expect(within(card).queryByText(FEED)).toBeNull();
    expect(within(card).queryByRole("button", { name: "Make link" })).toBeNull();
  });

  it("asks before making a new link, then shows its address", async () => {
    const calls = stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link: existing() }),
      [`POST ${linkUrl}`]: () => Response.json(made(), { status: 201 }),
    });
    const { user } = open();

    const card = await section();
    await user.click(await within(card).findByRole("button", { name: "Make a new link" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/old link stops working/)).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(within(dialog).getByRole("button", { name: "Make new link" }));
    expect(await within(card).findByText(FEED)).toBeVisible();
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("asks before turning the feed off, then deletes the link", async () => {
    let link: CalendarFeedLink | null = existing();
    const calls = stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link }),
      [`DELETE ${linkUrl}`]: () => {
        link = null;
        return new Response(null, { status: 204 });
      },
    });
    const { user } = open();

    const card = await section();
    await user.click(await within(card).findByRole("button", { name: "Turn off feed" }));
    const dialog = await screen.findByRole("dialog");
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(within(dialog).getByRole("button", { name: "Turn off feed" }));
    expect(await within(card).findByRole("button", { name: "Make link" })).toBeVisible();
    expect(calls.some((call) => call.method === "DELETE" && call.path === linkUrl)).toBe(true);
  });

  it("saves the switch with a PATCH", async () => {
    let link = existing();
    const calls = stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link }),
      [`PATCH ${linkUrl}`]: (call) => {
        link = { ...link, ...setCalendarFeedLinkSchema.parse(call.body) };
        return link;
      },
    });
    const { user } = open();

    const card = await section();
    const toggle = await within(card).findByRole("switch", { name: "Only events I take part in" });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);

    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "Only events I take part in" })).toBeChecked();
    });
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ onlyTakingPart: true });
  });
});

describe("Calendar › Members' feed links", () => {
  it("lists the links, and ends one after a confirmation", async () => {
    let links = [memberLink()];
    const calls = stubApi({
      ...platform(),
      [`GET ${linkUrl}`]: () => ({ link: null }),
      [`GET ${linksUrl}`]: () => ({ links }),
      [`DELETE ${linksUrl}/${BERT}`]: () => {
        links = [];
        return new Response(null, { status: 204 });
      },
    });
    const { user } = open();

    const table = await screen.findByRole("table", { name: "Members' feed links" });
    expect(within(table).getByRole("cell", { name: "Bert" })).toBeVisible();
    expect(within(table).getByRole("cell", { name: "Never" })).toBeVisible();

    await user.click(within(table).getByRole("button", { name: "End link" }));
    const dialog = await screen.findByRole("dialog");
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    await user.click(within(dialog).getByRole("button", { name: "End link" }));

    expect(await screen.findByText("No member has a feed link.")).toBeVisible();
    expect(calls.some((call) => call.method === "DELETE" && call.path.endsWith(BERT))).toBe(true);
  });

  it("says so when no member has a link", async () => {
    stubApi({
      ...platform(),
      [`GET ${linkUrl}`]: () => ({ link: null }),
      [`GET ${linksUrl}`]: () => ({ links: [] }),
    });
    open();

    expect(await screen.findByText("No member has a feed link.")).toBeVisible();
  });

  it("is hidden from a member who is not an admin", async () => {
    const calls = stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link: null }),
      [`GET ${linksUrl}`]: () => ({ links: [] }),
    });
    open();

    await within(await section()).findByRole("button", { name: "Make link" });
    expect(screen.queryByRole("table")).toBeNull();
    expect(calls.some((call) => call.path === linksUrl)).toBe(false);
  });
});
