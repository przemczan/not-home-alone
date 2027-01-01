import {
  setCalendarFeedLinkSchema,
  type CalendarFeedLink,
  type MadeCalendarFeedLink,
  type MemberCalendarFeedLink,
} from "@nothomealone/contracts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calendarSurface } from "./surfaces/calendar/calendar-surface.tsx";
import { renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const BERT = "5a1e0d33-6b7c-4d8e-9f01-2a3b4c5d6e7f";
const linkUrl = "/api/v1/calendar/feed-link";
const linksUrl = "/api/v1/calendar/feed-links";
const FEED = "https://home.example/api/v1/calendar/feed/abcdefghijkl_secret";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** From 768px the made link opens in a dialog; below, in a bottom sheet. jsdom matches no query. */
function wideScreen() {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    Object.assign(matchMedia(query), { matches: query === "(min-width: 768px)" }),
  );
}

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
  "GET /api/v1/modules": () => ({
    modules: [{ key: "calendar", on: true, requires: [], permission: "edit" }],
  }),
  "GET /api/v1/members": () => ({ members: [] }),
});

function open() {
  return renderApp("/calendar/settings", [calendarSurface]);
}

async function section(): Promise<HTMLElement> {
  return screen.findByRole("region", { name: "Phone calendar" });
}

async function madeLink(): Promise<HTMLElement> {
  return screen.findByRole("dialog", { name: "Your phone calendar link" });
}

/** Asks the made link's dialog to close every way but Done: Escape, and a press outside it. */
async function tryToDismiss(user: ReturnType<typeof open>["user"]) {
  await user.keyboard("{Escape}");
  // The modal turns off pointer events behind it, so user-event can't click there: press directly.
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);
}

const memberLink = (overrides: Partial<MemberCalendarFeedLink> = {}): MemberCalendarFeedLink => ({
  memberId: BERT,
  displayName: "Bert",
  createdAt: "2026-12-01T09:30:00.000Z",
  lastFetchedAt: null,
  ...overrides,
});

describe("Calendar › Phone calendar", () => {
  it("makes a link, and shows its address once in a sheet only Done closes", async () => {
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
    await user.click(within(card).getByRole("button", { name: "Create link" }));

    const sheet = await madeLink();
    // A Vaul bottom sheet on a phone, with no handle to drag it away and no close button.
    expect(sheet).toHaveAttribute("data-vaul-drawer-direction", "bottom");
    expect(sheet.querySelector("[data-vaul-handle]")).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Close" })).toBeNull();
    expect(within(sheet).getByRole("textbox", { name: "Feed link" })).toHaveTextContent(FEED);
    expect(calls.find((call) => call.method === "POST" && call.path === linkUrl)?.body).toEqual({
      onlyTakingPart: true,
    });
    expect(within(sheet).getByText("Shown only this once")).toBeVisible();
    expect(within(sheet).getByText(/You won't see it again/)).toBeVisible();
    expect(within(sheet).getByRole("link", { name: "Add to calendar" })).toHaveAttribute(
      "href",
      made().webcalUrl,
    );
    expect(within(sheet).getByText(/Add Subscribed Calendar/)).toBeVisible();
    expect(within(sheet).getByText(/From URL/)).toBeVisible();
    // Behind it the card already shows the link as active, without its address.
    expect(await within(card).findByText("Active")).toBeVisible();
    expect(within(card).queryByText(FEED)).toBeNull();

    await tryToDismiss(user);
    expect(await madeLink()).toBeVisible();

    await user.click(within(sheet).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(within(card).getByText(/Made on .*, never fetched/)).toBeVisible();
    expect(screen.queryByText(FEED)).toBeNull();
  });

  it("shows the made link in a dialog on a wide screen, which only Done closes", async () => {
    wideScreen();
    stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link: null }),
      [`POST ${linkUrl}`]: () => Response.json(made(), { status: 201 }),
    });
    const { user } = open();

    await user.click(await within(await section()).findByRole("button", { name: "Create link" }));

    const dialog = await madeLink();
    expect(dialog).not.toHaveAttribute("data-vaul-drawer");
    expect(within(dialog).queryByRole("button", { name: "Close" })).toBeNull();
    expect(within(dialog).getByText("Shown only this once")).toBeVisible();
    expect(within(dialog).getByRole("textbox", { name: "Feed link" })).toHaveTextContent(FEED);

    await tryToDismiss(user);
    expect(await madeLink()).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("copies the link and says so", async () => {
    stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link: null }),
      [`POST ${linkUrl}`]: () => Response.json(made(), { status: 201 }),
    });
    const { user } = open();

    await user.click(await within(await section()).findByRole("button", { name: "Create link" }));
    const sheet = await madeLink();
    await user.click(within(sheet).getByRole("button", { name: "Copy" }));

    expect(await navigator.clipboard.readText()).toBe(FEED);
    expect(within(sheet).getByRole("button", { name: "Copied" })).toBeVisible();
    // Announced politely; the warning above is a status too.
    expect(within(sheet).getByText("Copied", { selector: "[role=status]" })).toBeInTheDocument();
  });

  it("selects the link and says to copy it by hand when the clipboard refuses", async () => {
    stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link: null }),
      [`POST ${linkUrl}`]: () => Response.json(made(), { status: 201 }),
    });
    const { user } = open();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));

    await user.click(await within(await section()).findByRole("button", { name: "Create link" }));
    const sheet = await madeLink();
    await user.click(within(sheet).getByRole("button", { name: "Copy" }));

    const box = within(sheet).getByRole("textbox", { name: "Feed link" });
    expect(await within(sheet).findByText(/couldn't be copied/)).toBeVisible();
    expect(box).toHaveAccessibleDescription(/couldn't be copied/);
    expect(window.getSelection()?.toString()).toBe(FEED);
    expect(within(sheet).getByRole("button", { name: "Copy" })).toBeVisible();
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
    expect(within(card).getByText("Active")).toBeVisible();
    expect(within(card).queryByText(FEED)).toBeNull();
    expect(within(card).queryByRole("button", { name: "Create link" })).toBeNull();
  });

  it("asks before making a new link, then shows its address once", async () => {
    const calls = stubApi({
      ...platform(false),
      [`GET ${linkUrl}`]: () => ({ link: existing() }),
      [`POST ${linkUrl}`]: () => Response.json(made(), { status: 201 }),
    });
    const { user } = open();

    const card = await section();
    await user.click(await within(card).findByRole("button", { name: "Create new link" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/old link stops working/)).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(within(dialog).getByRole("button", { name: "Create new link" }));
    const sheet = await madeLink();
    expect(within(sheet).getByRole("textbox", { name: "Feed link" })).toHaveTextContent(FEED);
    expect(within(sheet).getByText("Shown only this once")).toBeVisible();
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);

    await user.click(within(sheet).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(within(card).queryByText(FEED)).toBeNull();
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
    expect(await within(card).findByRole("button", { name: "Create link" })).toBeVisible();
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

    await within(await section()).findByRole("button", { name: "Create link" });
    expect(screen.queryByRole("table")).toBeNull();
    expect(calls.some((call) => call.path === linksUrl)).toBe(false);
  });
});
