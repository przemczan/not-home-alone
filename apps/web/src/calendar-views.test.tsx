import {
  calendarEventChangedEvent,
  type CalendarOccurrence,
  type LiveEvent,
  type Member,
  type OutsideCalendar,
  type OutsideOccurrence,
  type Permission,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { surfaces } from "./surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const DENTIST_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const SWIMMING_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const WARSAW = "Europe/Warsaw";
const NEW_YORK = "America/New_York";

/** The zone the device's clock is in, as the tests play it; the family's by default. */
let deviceZone = WARSAW;
/** Whether the screen is as wide as a tablet's or wider; a phone's by default. */
let wide = false;

beforeEach(() => {
  deviceZone = WARSAW;
  wide = false;
  // Today is Monday 14 December 2026, 10:30 in Warsaw. Only Date is faked, so timers still run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T09:30:00.000Z"));
  // oxlint-disable-next-line typescript/unbound-method -- called below with the formatter as `this`.
  const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolvedOptions.call(this), timeZone: deviceZone };
  });
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    Object.assign(matchMedia(query), { matches: wide && query === "(min-width: 768px)" }),
  );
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

/** Anna's dentist on Tuesday 15 December 2026, 10:00–11:00 in Warsaw, with nobody taking part. */
const dentist: CalendarOccurrence = {
  kind: "event",
  eventId: DENTIST_ID,
  occurrence: null,
  title: "Dentist",
  place: "",
  placeLink: null,
  category: "appointment",
  private: false,
  ownerId: ANNA,
  participantIds: [],
  repeats: false,
  allDay: false,
  start: "2026-12-15T10:00",
  end: "2026-12-15T11:00",
  timeZone: WARSAW,
  startsAt: "2026-12-15T09:00:00.000Z",
  endsAt: "2026-12-15T10:00:00.000Z",
  turns: null,
};

/** Ben's swimming every Thursday at 17:00 in Warsaw, at its occurrence on 17 December. */
const swimming: CalendarOccurrence = {
  ...dentist,
  eventId: SWIMMING_ID,
  occurrence: "2026-12-17T17:00",
  title: "Swimming",
  category: "sport",
  participantIds: [BEN],
  repeats: true,
  start: "2026-12-17T17:00",
  end: "2026-12-17T18:00",
  startsAt: "2026-12-17T16:00:00.000Z",
  endsAt: "2026-12-17T17:00:00.000Z",
};

const SCHOOL_ID = "7f0c2a5e-1d3b-4c6a-8e9f-0a1b2c3d4e5f";
const CLUB_ID = "8a1d3b6f-2e4c-4d7b-9fa0-1b2c3d4e5f60";

const school: OutsideCalendar = {
  id: SCHOOL_ID,
  name: "School",
  colour: "teal",
  private: false,
  hidden: false,
  owner: { memberId: BEN, displayName: "Ben", removed: false },
  lastUpdatedAt: "2026-12-14T08:00:00.000Z",
  error: null,
  skippedEvents: 0,
  refreshing: false,
};

const concert: OutsideOccurrence = {
  kind: "outside",
  id: "concert-1",
  calendarId: SCHOOL_ID,
  title: "Christmas concert",
  place: "School hall",
  description: "White shirts.",
  allDay: false,
  start: "2026-12-14T17:00",
  end: "2026-12-14T18:00",
  timeZone: WARSAW,
  startsAt: "2026-12-14T16:00:00.000Z",
  endsAt: "2026-12-14T17:00:00.000Z",
};

function platform(
  occurrences: () => readonly CalendarOccurrence[] = () => [dentist, swimming],
  permission: Permission = "edit",
  familyZone = WARSAW,
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs({}, { name: null, timeZone: familyZone }),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "calendar", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/calendar/occurrences": () => ({ occurrences: occurrences() }),
    "GET /api/v1/calendar/birthdays": () => ({ birthdays: [] }),
  };
}

const hiddenUrl = (id: string) => `/api/v1/calendar/outside-calendars/${id}/hidden`;

type Calls = ReturnType<typeof stubApi>;

function occurrenceQueries(calls: Calls): readonly string[] {
  return calls
    .filter((call) => call.path === "/api/v1/calendar/occurrences")
    .map((call) => call.query.toString());
}

/** The address the app shows now, its search decoded. */
function addressOf(router: ReturnType<typeof renderApp>["router"]): string {
  return decodeURIComponent(router.state.location.href);
}

describe("the calendar's views", () => {
  it("opens on this month, and keeps the view picked in the address", async () => {
    const calls = stubApi(platform());
    const { user, router } = renderApp("/calendar", surfaces);

    expect(await screen.findByRole("heading", { level: 2, name: "December 2026" })).toBeVisible();
    await waitFor(() => {
      expect(occurrenceQueries(calls)).toEqual([
        "from=2026-11-30&to=2027-01-03&timeZone=Europe%2FWarsaw&outside=true",
      ]);
    });

    await user.click(screen.getByRole("radio", { name: "Week" }));
    expect(addressOf(router)).toBe("/calendar?view=week");
    expect(
      await screen.findByRole("heading", { level: 2, name: /^Dec 14\s–\s20, 2026$/ }),
    ).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "List" }));
    expect(addressOf(router)).toBe("/calendar?view=list");
    expect(await screen.findByRole("button", { name: /^Dentist/ })).toBeVisible();
  });

  it("fetches the next range on Next, and comes back on Today", async () => {
    const calls = stubApi(platform());
    const { user, router } = renderApp("/calendar?view=month&date=2026-12-14", surfaces);
    await screen.findByRole("heading", { level: 2, name: "December 2026" });

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(addressOf(router)).toBe("/calendar?view=month&date=2027-01-14");
    expect(await screen.findByRole("heading", { level: 2, name: "January 2027" })).toBeVisible();
    await waitFor(() => {
      expect(occurrenceQueries(calls)).toContain(
        "from=2026-12-28&to=2027-01-31&timeZone=Europe%2FWarsaw&outside=true",
      );
    });

    await user.click(screen.getByRole("button", { name: "Previous" }));
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(addressOf(router)).toBe("/calendar?view=month&date=2026-11-14");
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(addressOf(router)).toBe("/calendar?view=month&date=2026-12-14");
  });

  it("opens an event at its occurrence", async () => {
    stubApi(platform());
    const { user, router } = renderApp("/calendar?view=list", surfaces);

    await user.click(await screen.findByRole("button", { name: /^Swimming/ }));
    expect(addressOf(router)).toBe(`/calendar/events/${SWIMMING_ID}?at=2026-12-17T17:00`);
  });

  it("narrows the events to the members picked, and to those I take part in", async () => {
    const calls = stubApi(platform());
    const { user, router } = renderApp("/calendar?view=list", surfaces);
    expect(await screen.findByRole("button", { name: /^Dentist/ })).toBeVisible();

    // A phone folds the filters behind "Filters".
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    const whose = screen.getByRole("group", { name: "Whose events" });
    await user.click(within(whose).getByRole("button", { name: "Ben" }));
    expect(addressOf(router)).toBe(`/calendar?view=list&members=${BEN}`);
    expect(await screen.findByRole("button", { name: /^Swimming/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Dentist/ })).toBeNull();

    // Anna owns the dentist, which nobody takes part in.
    await user.click(within(whose).getByRole("button", { name: "Anna" }));
    expect(addressOf(router)).toBe(`/calendar?view=list&members=${BEN},${ANNA}`);
    expect(await screen.findByRole("button", { name: /^Dentist/ })).toBeVisible();

    await user.click(screen.getByRole("switch", { name: "Only events I take part in" }));
    expect(addressOf(router)).toBe(`/calendar?view=list&members=${BEN},${ANNA}&mine=1`);
    await waitFor(() => {
      expect(occurrenceQueries(calls).at(-1)).toBe(
        "from=2026-12-01&to=2026-12-31&timeZone=Europe%2FWarsaw&outside=true&takingPart=true",
      );
    });
  });

  it("draws each event in its first member's colour, and the owner's when nobody takes part", async () => {
    wide = true;
    stubApi(platform());
    renderApp("/calendar?view=list", surfaces);

    const swimmingEvent = await screen.findByRole("button", { name: /^Swimming/ });
    expect(swimmingEvent).toHaveClass("bg-(--nha-member-tint)");
    expect(swimmingEvent.style.getPropertyValue("--nha-member-tint")).toBe(
      "var(--nha-member-green-subtle)",
    );
    expect(
      screen.getByRole("button", { name: /^Dentist/ }).style.getPropertyValue("--nha-member-tint"),
    ).toBe("var(--nha-member-orange-subtle)");
  });

  it("refetches the range shown when an event changes elsewhere", async () => {
    let shown: readonly CalendarOccurrence[] = [dentist];
    const server = liveServer();
    stubApi(platform(() => shown));
    renderApp("/calendar?view=list", surfaces, server.createClient);
    expect(await screen.findByRole("button", { name: /^Dentist/ })).toBeVisible();

    shown = [{ ...dentist, title: "Dentist, moved" }];
    server.send({
      type: calendarEventChangedEvent.type,
      occurredAt: "2026-12-14T09:31:00.000Z",
      sequence: 1,
      eventId: DENTIST_ID,
    });

    expect(await screen.findByRole("button", { name: /^Dentist, moved/ })).toBeVisible();
  });

  it("shows the device's time, and redraws in family time on the switch", async () => {
    deviceZone = NEW_YORK;
    const calls = stubApi(platform());
    const { user } = renderApp("/calendar?view=list", surfaces);

    expect(await screen.findByRole("button", { name: /^Dentist/ })).toHaveTextContent(
      /4:00\D+5:00/,
    );
    // "Show family time" joins the filters, which a phone folds.
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    expect(screen.getByText("Times in New York time")).toBeVisible();

    await user.click(screen.getByRole("switch", { name: "Show family time" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Dentist/ })).toHaveTextContent(/10:00\D+11:00/);
    });
    // The list shows the month, cut in the zone shown.
    expect(occurrenceQueries(calls)).toContain(
      "from=2026-12-01&to=2026-12-31&timeZone=Europe%2FWarsaw&outside=true",
    );
    await user.click(screen.getByRole("switch", { name: "Show family time" }));
  });
});

describe("the toolbar's filters", () => {
  it("fold behind Filters on a phone, which says who is shown", async () => {
    stubApi(platform());
    const { user } = renderApp(`/calendar?view=list`, surfaces);

    const filters = await screen.findByRole("button", { name: "Filters Everyone" });
    expect(filters).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: "Whose events" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Only events I take part in" })).toBeNull();

    await user.click(filters);
    expect(filters).toHaveAttribute("aria-expanded", "true");
    const whose = screen.getByRole("group", { name: "Whose events" });
    await user.click(within(whose).getByRole("button", { name: "Ben" }));
    await user.click(screen.getByRole("switch", { name: "Only events I take part in" }));
    expect(
      await screen.findByRole("button", { name: "Filters Ben · Only events I take part in" }),
    ).toBeVisible();
  });

  it("show in the toolbar from 768px", async () => {
    wide = true;
    stubApi(platform());
    renderApp("/calendar?view=list", surfaces);

    expect(await screen.findByRole("group", { name: "Whose events" })).toBeVisible();
    expect(screen.getByRole("switch", { name: "Only events I take part in" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Filters/ })).toBeNull();
  });
});

describe("the calendar's card", () => {
  it("shows skeletons while the events load the first time", async () => {
    stubApi({
      ...platform(),
      // Never answered, so the events stay loading.
      "GET /api/v1/calendar/occurrences": () => new Promise<never>(() => undefined),
    });
    renderApp("/calendar?view=list", surfaces);

    expect(await screen.findByRole("status", { name: "Loading events" })).toBeVisible();
    // The toolbar stays, so the view or the period can still change.
    expect(screen.getByRole("radio", { name: "List" })).toBeVisible();
  });

  it("says when the events couldn't be loaded, and loads them again on Try again", async () => {
    let failing = true;
    stubApi({
      ...platform(),
      "GET /api/v1/calendar/occurrences": () =>
        failing ? problem("/problems/internal", 500) : { occurrences: [dentist] },
    });
    const { user } = renderApp("/calendar?view=list", surfaces);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The events couldn't be loaded.");
    expect(alert).toHaveTextContent("Check the connection and try again.");
    expect(screen.queryByRole("button", { name: /^Dentist/ })).toBeNull();

    failing = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /^Dentist/ })).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says so when the list has no events, but keeps an empty month's grid", async () => {
    wide = true;
    stubApi(platform(() => []));
    const { user } = renderApp("/calendar?view=list", surfaces);

    expect(await screen.findByText("Events you and your family make show here.")).toBeVisible();
    expect(screen.getByText("Nothing planned.", { selector: "p" })).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "Month" }));
    expect(await screen.findByRole("link", { name: /December 16, 2026/ })).toBeVisible();
    expect(screen.queryByText("Events you and your family make show here.")).toBeNull();
  });
});

describe("making an event from the views", () => {
  it("starts a new event on a day picked by a member with edit", async () => {
    wide = true;
    stubApi(platform());
    const { user, router } = renderApp("/calendar?view=month&date=2026-12-14", surfaces);

    await user.click(
      await screen.findByRole("link", { name: /^New event on .*December 16, 2026/ }),
    );
    expect(addressOf(router)).toBe("/calendar/new?date=2026-12-16");
    // The form opens as a dialog over the calendar.
    const dialog = await screen.findByRole("dialog", { name: "New event" });
    expect(within(dialog).getByRole("switch", { name: "All day" })).toBeChecked();
    expect(within(dialog).getByLabelText(/^Start date/)).toHaveValue("2026-12-16");
  });

  it("offers a member with view no New event, and no day to pick", async () => {
    wide = true;
    stubApi(platform(undefined, "view"));
    renderApp("/calendar?view=month&date=2026-12-14", surfaces);

    expect(await screen.findByRole("heading", { level: 2, name: "December 2026" })).toBeVisible();
    await screen.findByRole("radio", { name: "Month" });
    expect(screen.queryByRole("link", { name: "New event" })).toBeNull();
    expect(screen.queryByRole("link", { name: /December 16, 2026/ })).toBeNull();
  });
});

describe("the phone's month", () => {
  it("lists the day picked under the grid", async () => {
    stubApi(platform());
    const { user, router } = renderApp("/calendar", surfaces);

    // Today has nothing planned.
    expect(
      await screen.findByRole("heading", { level: 2, name: "Monday, December 14, 2026" }),
    ).toBeVisible();
    expect(await screen.findByText("Nothing planned.")).toBeVisible();

    await user.click(await screen.findByRole("link", { name: /December 17, 2026/ }));
    expect(addressOf(router)).toBe("/calendar?date=2026-12-17");
    const thursday = await screen.findByRole("list", { name: "Thursday, December 17, 2026" });
    expect(within(thursday).getByRole("link", { name: /^Swimming/ })).toHaveAttribute(
      "href",
      `/calendar/events/${SWIMMING_ID}?at=2026-12-17T17%3A00`,
    );
  });

  it("ends the day's list with New event on this day, which starts an event on it", async () => {
    stubApi(platform());
    const { user, router } = renderApp("/calendar?date=2026-12-17", surfaces);

    await screen.findByRole("list", { name: "Thursday, December 17, 2026" });
    await user.click(screen.getByRole("link", { name: "New event on this day" }));
    expect(addressOf(router)).toBe("/calendar/new?date=2026-12-17");
    const sheet = await screen.findByRole("dialog", { name: "New event" });
    expect(within(sheet).getByRole("switch", { name: "All day" })).toBeChecked();
    expect(within(sheet).getByLabelText(/^Start date/)).toHaveValue("2026-12-17");
  });

  it("offers a member with view no New event on this day", async () => {
    stubApi(platform(undefined, "view"));
    renderApp("/calendar?date=2026-12-17", surfaces);

    expect(await screen.findByRole("list", { name: "Thursday, December 17, 2026" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "New event on this day" })).toBeNull();
  });
});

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

describe("an outside calendar's event", () => {
  it("opens read-only over the calendar, without leaving it", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/calendar/occurrences": () => ({ occurrences: [concert] }),
      "GET /api/v1/calendar/outside-calendars": () => ({ calendars: [school] }),
    });
    const { user, router } = renderApp("/calendar", surfaces);

    await user.click(await screen.findByRole("button", { name: /^Christmas concert.*School$/ }));
    const dialog = await screen.findByRole("dialog", { name: "Christmas concert" });
    for (const fact of ["School", "Monday, December 14, 2026", "School hall", "White shirts."]) {
      expect(within(dialog).getByText(fact)).toBeVisible();
    }
    expect(within(dialog).getByText(/^5:00.PM – 6:00.PM$/)).toBeVisible();
    // Nothing but closing it: no edit, delete, comments, reminders or send to chat.
    expect(
      within(dialog)
        .getAllByRole("button")
        .every((button) => button.textContent === "Close" || button.ariaLabel === "Close"),
    ).toBe(true);
    expect(within(dialog).queryByRole("link")).toBeNull();
    expect(addressOf(router)).toBe("/calendar");
  });

  it("still shows when the outside calendars' list fails", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/calendar/occurrences": () => ({ occurrences: [concert] }),
      "GET /api/v1/calendar/outside-calendars": () => problem("/problems/internal", 500),
    });
    renderApp("/calendar", surfaces);

    expect(
      await screen.findByRole("button", { name: /^Christmas concert.*Outside calendar$/ }),
    ).toBeVisible();
  });

  it("is hidden and shown by its calendar's chip, which goes back if the server refuses", async () => {
    wide = true;
    let refuse = false;
    let hidden = false;
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/calendar/occurrences": () => ({ occurrences: hidden ? [] : [concert] }),
      "GET /api/v1/calendar/outside-calendars": () => ({ calendars: [{ ...school, hidden }] }),
      [`PUT ${hiddenUrl(SCHOOL_ID)}`]: () => {
        if (refuse) return problem("/problems/internal", 500);
        hidden = !hidden;
        return { ...school, hidden };
      },
    });
    const { user } = renderApp("/calendar?view=list", surfaces);
    const chips = await screen.findByRole("group", { name: "Outside calendars" });
    const chip = within(chips).getByRole("button", { name: "School", pressed: true });
    expect(await screen.findByRole("button", { name: /^Christmas concert/ })).toBeVisible();

    await user.click(chip);
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^Christmas concert/ })).toBeNull();
    });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    expect(calls.find((call) => call.path === hiddenUrl(SCHOOL_ID))?.body).toEqual({
      hidden: true,
    });

    refuse = true;
    await user.click(chip);
    expect(await screen.findByText("Something went wrong. Try again.")).toBeVisible();
    expect(chip).toHaveAttribute("aria-pressed", "false");

    // They belong to no member, so with one picked they can't be shown.
    await user.click(screen.getByRole("button", { name: "Ben" }));
    expect(chip).toBeDisabled();
    expect(chips).toHaveAccessibleDescription("Outside calendars show only with Everyone.");
  });

  it("keeps a second calendar hidden while the first one's answer comes in", async () => {
    wide = true;
    const club: OutsideCalendar = { ...school, id: CLUB_ID, name: "Club" };
    const schoolAnswer = Promise.withResolvers<OutsideCalendar>();
    const calls = stubApi({
      ...platform(),
      // The server has saved neither choice yet.
      "GET /api/v1/calendar/outside-calendars": () => ({ calendars: [school, club] }),
      [`PUT ${hiddenUrl(SCHOOL_ID)}`]: () => schoolAnswer.promise,
      [`PUT ${hiddenUrl(CLUB_ID)}`]: () => new Promise<never>(() => undefined),
    });
    const { user, queryClient } = renderApp("/calendar", surfaces);
    const chips = await screen.findByRole("group", { name: "Outside calendars" });
    await user.click(within(chips).getByRole("button", { name: "School" }));
    await user.click(within(chips).getByRole("button", { name: "Club" }));
    const listed = () => calls.filter((call) => call.path.endsWith("/outside-calendars")).length;
    const listedBefore = listed();

    schoolAnswer.resolve({ ...school, hidden: true });
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(1);
    });
    expect(listed()).toBe(listedBefore);
    expect(within(chips).getByRole("button", { name: "Club" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});
