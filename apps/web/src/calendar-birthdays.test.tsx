import type {
  CalendarBirthdayItem,
  CalendarEvent,
  CalendarOccurrenceItem,
  Member,
  Permission,
  UpcomingBirthday,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { surfaces } from "./surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GRANDMA_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const AT = "2026-12-12T10:00:00.000Z";
const WARSAW = "Europe/Warsaw";

/** How wide the screen is, in px, as the tests play it; a phone's by default. */
let screenWidth = 360;

beforeEach(() => {
  screenWidth = 360;
  // Today is Monday 14 December 2026, 10:30 in Warsaw. Only Date is faked, so timers still run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T09:30:00.000Z"));
  // oxlint-disable-next-line typescript/unbound-method -- called below with the formatter as `this`.
  const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolvedOptions.call(this), timeZone: WARSAW };
  });
  // Each `(min-width: …px)` query matches up to the screen's width.
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const min = /\(min-width: (\d+)px\)/.exec(query)?.[1];
    return Object.assign(matchMedia(query), {
      matches: min !== undefined && screenWidth >= Number(min),
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const member = (id: string, displayName: string, colour: Member["colour"]): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role: id === ANNA ? "parent" : "child",
  isAdmin: false,
  state: "active",
  colour,
  customColour: null,
  avatarUrl: null,
  birthday: null,
});

const members = [member(ANNA, "Anna", "orange"), member(BEN, "Ben", "green")];

/** Ben's profile birthday today, Monday 14 December, when he turns 9. */
const bensBirthday: CalendarBirthdayItem = {
  kind: "birthday",
  id: `birthday-${BEN}`,
  memberId: BEN,
  displayName: "Ben",
  date: "2026-12-14",
  allDay: true,
  start: "2026-12-14",
  end: "2026-12-14",
  turns: 9,
};

const upcoming: readonly UpcomingBirthday[] = [
  {
    source: "profile",
    id: `birthday-${BEN}`,
    memberId: BEN,
    displayName: "Ben",
    date: "2026-12-14",
    turns: 9,
  },
  {
    source: "event",
    eventId: GRANDMA_ID,
    occurrence: "2026-12-15",
    title: "Grandma",
    date: "2026-12-15",
    turns: 80,
  },
  {
    source: "profile",
    id: `birthday-${ANNA}`,
    memberId: ANNA,
    displayName: "Anna",
    date: "2027-01-20",
    turns: null,
  },
  ...["Ada", "Bea", "Cy", "Dot"].map((title, index): UpcomingBirthday => ({
    source: "event",
    eventId: GRANDMA_ID,
    occurrence: null,
    title,
    date: `2027-03-0${String(index + 1)}`,
    turns: null,
  })),
];

/** Grandma's birthday, a Birthday event made in the calendar, every year from 15 December. */
const grandma: CalendarEvent = {
  id: GRANDMA_ID,
  occurrence: "2026-12-15",
  title: "Grandma",
  description: "",
  place: "",
  placeLink: null,
  category: "birthday",
  private: false,
  ownerId: ANNA,
  participants: [],
  allDay: true,
  start: "2026-12-15",
  end: "2026-12-15",
  timeZone: null,
  startsAt: null,
  endsAt: null,
  repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
  changed: false,
  birthYear: 1946,
  createdAt: AT,
  updatedAt: AT,
};

function platform(
  options: {
    readonly permission?: Permission;
    readonly occurrences?: readonly CalendarOccurrenceItem[];
    readonly birthdays?: readonly UpcomingBirthday[];
  } = {},
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs({}, { name: null, timeZone: WARSAW }),
    "GET /api/v1/modules": () => ({
      modules: [
        { key: "calendar", on: true, requires: [], permission: options.permission ?? "edit" },
      ],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/calendar/participants": () => ({ participants: [] }),
    "GET /api/v1/calendar/occurrences": () => ({ occurrences: options.occurrences ?? [] }),
    "GET /api/v1/calendar/birthdays": () => ({ birthdays: options.birthdays ?? upcoming }),
  };
}

/** The address the app shows now, its search decoded. */
function addressOf(router: ReturnType<typeof renderApp>["router"]): string {
  return decodeURIComponent(router.state.location.href);
}

describe("Upcoming birthdays", () => {
  beforeEach(() => {
    // From 1280px, a side card beside the calendar.
    screenWidth = 1280;
  });

  it("lists the 5 nearest of the next 12 months, with Today, Tomorrow and the age turned", async () => {
    const calls = stubApi(platform());
    renderApp("/calendar?view=list", surfaces);

    const panel = await screen.findByRole("list", { name: "Upcoming birthdays" });
    const items = within(panel).getAllByRole("link");
    expect(items.map((item) => item.textContent)).toEqual([
      "🎂Ben Mon, Dec 14 · Today · Turns 9",
      "🎂Grandma Tue, Dec 15 · Tomorrow · Turns 80",
      "🎂Anna Wed, Jan 20",
      "🎂Ada Mon, Mar 1",
      "🎂Bea Tue, Mar 2",
    ]);
    expect(calls.find((call) => call.path === "/api/v1/calendar/birthdays")?.query.toString()).toBe(
      "from=2026-12-14&to=2027-12-13",
    );
  });

  it("opens a profile birthday's member, and a Birthday event at its occurrence", async () => {
    stubApi(platform());
    const { user, router } = renderApp("/calendar?view=list", surfaces);

    const panel = await screen.findByRole("list", { name: "Upcoming birthdays" });
    expect(within(panel).getByRole("link", { name: /^Grandma/ })).toHaveAttribute(
      "href",
      `/calendar/events/${GRANDMA_ID}?at=2026-12-15`,
    );
    await user.click(within(panel).getByRole("link", { name: /^Ben/ }));
    expect(addressOf(router)).toBe(`/members/${BEN}`);
  });

  it("says when there are none", async () => {
    stubApi(platform({ birthdays: [] }));
    renderApp("/calendar?view=list", surfaces);

    expect(await screen.findByText("No birthdays in the next 12 months")).toBeVisible();
  });

  it("offers Add birthday to a member with edit alone", async () => {
    stubApi(platform({ permission: "view" }));
    renderApp("/calendar?view=list", surfaces);

    expect(await screen.findByRole("list", { name: "Upcoming birthdays" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Add birthday" })).toBeNull();
  });

  it("shows all of them on their own page, by month", async () => {
    stubApi(platform());
    const { user, router } = renderApp("/calendar?view=list", surfaces);

    await user.click(await screen.findByRole("link", { name: "Show all" }));
    expect(addressOf(router)).toBe("/calendar/birthdays");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Upcoming birthdays" }),
    ).toBeVisible();
    const months = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(months).toEqual(["December 2026", "January 2027", "March 2027"]);
    const march = screen.getByRole("list", { name: "March 2027" });
    expect(within(march).getAllByRole("link")).toHaveLength(4);
    const december = screen.getByRole("list", { name: "December 2026" });
    expect(within(december).getAllByRole("link")).toHaveLength(2);
  });

  it("is folded above the calendar under 1280px, its line naming the next two", async () => {
    screenWidth = 1024;
    stubApi(platform());
    const { user } = renderApp("/calendar?view=list", surfaces);

    const fold = await screen.findByRole("button", {
      name: "Upcoming birthdays Ben, today · Grandma, tomorrow",
    });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list", { name: "Upcoming birthdays" })).toBeNull();

    await user.click(fold);
    expect(fold).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("list", { name: "Upcoming birthdays" });
    expect(within(panel).getAllByRole("link")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Show all" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Add birthday" })).toBeVisible();
  });
});

describe("a profile birthday in the views", () => {
  it("is drawn on its day with the age turned, and opens the member rather than an event", async () => {
    const calls = stubApi(platform({ occurrences: [bensBirthday] }));
    const { user, router } = renderApp("/calendar?view=list", surfaces);

    await user.click(await screen.findByRole("button", { name: /^🎂 Ben · Turns 9/ }));
    expect(addressOf(router)).toBe(`/members/${BEN}`);
    expect(calls.some((call) => call.path.startsWith("/api/v1/calendar/events"))).toBe(false);
  });

  it("is kept by its member's filter alone", async () => {
    stubApi(platform({ occurrences: [bensBirthday] }));
    const { user } = renderApp(`/calendar?view=list&members=${ANNA}`, surfaces);

    expect(await screen.findByText("Events you and your family make show here.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    const whose = await screen.findByRole("group", { name: "Whose events" });
    await user.click(within(whose).getByRole("button", { name: "Ben" }));
    expect(await screen.findByRole("button", { name: /^🎂 Ben/ })).toBeVisible();
  });
});

describe("Add birthday", () => {
  it("opens the form as a yearly all-day Birthday with a year of birth, which it sends, then goes back", async () => {
    const calls = stubApi({
      ...platform(),
      "POST /api/v1/calendar/events": () => Response.json(grandma, { status: 201 }),
    });
    const { user, router } = renderApp("/calendar?view=list", surfaces);

    await user.click(await screen.findByRole("button", { name: /^Upcoming birthdays/ }));
    await user.click(screen.getByRole("link", { name: "Add birthday" }));
    expect(addressOf(router)).toBe("/calendar/new?category=birthday");
    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Grandma");
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveValue("birthday");
    expect(screen.getByRole("switch", { name: "All day" })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Repeat" })).toHaveValue("year");
    const startDate = screen.getByLabelText(/^Start date/);
    await user.clear(startDate);
    await user.type(startDate, "2026-12-15");
    const year = screen.getByRole("spinbutton", { name: /^Year of birth/ });
    expect(year).toHaveAttribute("min", "1900");
    expect(year).toHaveAttribute("max", "2026");
    await user.type(year, "1946");
    await user.click(screen.getByRole("button", { name: "Make the event" }));

    // Saved, the form goes back to the list it was opened from.
    await waitFor(() => {
      expect(addressOf(router)).toBe("/calendar?view=list");
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      title: "Grandma",
      description: "",
      place: "",
      category: "birthday",
      allDay: true,
      start: "2026-12-15",
      end: "2026-12-15",
      participants: [],
      repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
      birthYear: 1946,
    });
    expect(screen.queryByRole("dialog", { name: "New event" })).toBeNull();
  });

  it("shows the year of birth only for a Birthday, and sends none for another category", async () => {
    const calls = stubApi({
      ...platform(),
      "POST /api/v1/calendar/events": () => Response.json(grandma, { status: 201 }),
    });
    const { user } = renderApp("/calendar/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Party");
    expect(screen.queryByRole("spinbutton", { name: /^Year of birth/ })).toBeNull();
    const category = screen.getByRole("combobox", { name: "Category" });
    await user.selectOptions(category, "Birthday");
    expect(screen.getByRole("switch", { name: "All day" })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Repeat" })).toHaveValue("year");
    await user.type(screen.getByRole("spinbutton", { name: /^Year of birth/ }), "1990");
    await user.selectOptions(category, "Holiday");
    expect(screen.queryByRole("spinbutton", { name: /^Year of birth/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Make the event" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).not.toHaveProperty("birthYear");
  });

  it("says why the server refused the year of birth", async () => {
    stubApi({
      ...platform(),
      "POST /api/v1/calendar/events": () => problem("/problems/birth-year-not-allowed", 400),
    });
    const { user } = renderApp("/calendar/new?category=birthday", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Grandma");
    const year = screen.getByRole("spinbutton", { name: /^Year of birth/ });
    await user.type(year, "1950");
    await user.click(screen.getByRole("button", { name: "Make the event" }));

    const reason = "The year of birth must be from 1900 to the year the birthday starts.";
    expect(await screen.findByRole("alert")).toHaveTextContent(reason);
    expect(year).toHaveAccessibleDescription(reason);
  });
});
