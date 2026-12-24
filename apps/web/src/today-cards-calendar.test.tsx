import {
  calendarEventCreatedEvent,
  type CalendarBirthdayItem,
  type CalendarOccurrence,
  type CalendarOccurrenceItem,
  type Member,
  type UpcomingBirthday,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { i18n } from "./shell/i18n.ts";
import { calendarSurface } from "./surfaces/calendar/calendar-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const DENTIST_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const SWIMMING_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const DIARY_ID = "61cfa374-8293-4b12-8354-6f708192a3b4";
const GRANDMA_ID = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const AT = "2026-12-12T10:00:00.000Z";
const WARSAW = "Europe/Warsaw";
const NEW_YORK = "America/New_York";

/** The zone the device's clock is in, as the tests play it; the family's by default. */
let deviceZone = WARSAW;

beforeEach(() => {
  deviceZone = WARSAW;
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
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await i18n.changeLanguage("en");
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

/** The dentist, today 10:00–11:00 in Warsaw, not repeating. */
const occurrence = (overrides: Partial<CalendarOccurrence> = {}): CalendarOccurrence => ({
  kind: "event",
  eventId: DENTIST_ID,
  occurrence: null,
  title: "Dentist",
  place: "",
  placeLink: null,
  category: "appointment",
  private: false,
  ownerId: ANNA,
  participantIds: [BEN],
  repeats: false,
  allDay: false,
  start: "2026-12-14T10:00",
  end: "2026-12-14T11:00",
  timeZone: WARSAW,
  startsAt: "2026-12-14T09:00:00.000Z",
  endsAt: "2026-12-14T10:00:00.000Z",
  turns: null,
  ...overrides,
});

/** Swimming every Monday, at today's occurrence, 17:00–18:00 in Warsaw. */
const swimming = occurrence({
  eventId: SWIMMING_ID,
  occurrence: "2026-12-14T17:00",
  title: "Swimming",
  category: "sport",
  repeats: true,
  start: "2026-12-14T17:00",
  end: "2026-12-14T18:00",
  startsAt: "2026-12-14T16:00:00.000Z",
  endsAt: "2026-12-14T17:00:00.000Z",
});

/** Anna's private diary day, all day today. */
const diary = occurrence({
  eventId: DIARY_ID,
  title: "Diary day",
  category: "other",
  private: true,
  participantIds: [],
  allDay: true,
  start: "2026-12-14",
  end: "2026-12-14",
  timeZone: null,
  startsAt: null,
  endsAt: null,
});

/** Ben's profile birthday today, which the calendar lists among the occurrences too. */
const bensBirthdayItem: CalendarBirthdayItem = {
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

/** Grandma's Birthday event, tomorrow, as the occurrences of a range reaching it list it. */
const grandmasBirthdayItem = occurrence({
  eventId: GRANDMA_ID,
  occurrence: "2026-12-14",
  title: "Grandma",
  category: "birthday",
  repeats: true,
  allDay: true,
  start: "2026-12-14",
  end: "2026-12-14",
  timeZone: null,
  startsAt: null,
  endsAt: null,
  turns: 80,
});

/** The birthdays of the coming week, by date then name: four, of which the card names three. */
const week: readonly UpcomingBirthday[] = [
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
    date: "2026-12-17",
    turns: null,
  },
  {
    source: "event",
    eventId: GRANDMA_ID,
    occurrence: null,
    title: "Ada",
    date: "2026-12-19",
    turns: null,
  },
];

/** The platform's answers, with today's occurrences and the week's birthdays. */
function server(
  options: {
    readonly occurrences?: () => readonly CalendarOccurrenceItem[];
    readonly birthdays?: readonly UpcomingBirthday[];
    readonly language?: "en" | "pl";
  } = {},
): ApiRoutes {
  return {
    "GET /api/v1/session": () =>
      signedInAs(
        { id: ANNA, language: options.language ?? null },
        { name: null, timeZone: WARSAW },
      ),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "calendar", on: true, requires: [], permission: "edit" }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/calendar/occurrences": () => ({
      occurrences: options.occurrences?.() ?? [],
    }),
    "GET /api/v1/calendar/birthdays": () => ({ birthdays: options.birthdays ?? [] }),
  };
}

/** A live-updates client the test sends events through. */
function liveServer() {
  let callbacks: LiveUpdatesCallbacks | undefined;
  const createClient: LiveUpdatesClientFactory = (given) => {
    callbacks = given;
    return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
  };
  function send(event: Parameters<LiveUpdatesCallbacks["onEvent"]>[0]): void {
    if (callbacks === undefined) throw new Error("No client was made.");
    const { onEvent } = callbacks;
    act(() => {
      onEvent(event);
    });
  }
  return { createClient, send };
}

function render(createClient?: LiveUpdatesClientFactory) {
  return renderApp("/", [calendarSurface], createClient);
}

/** The rows of a list on the card, by its name, each as its link reads. */
async function rowsOf(name: string): Promise<HTMLElement[]> {
  return within(await screen.findByRole("list", { name })).getAllByRole("link");
}

describe("the calendar's Today card", () => {
  it("shows a loading state until both today's events and the birthdays arrive", async () => {
    stubApi({
      ...server(),
      "GET /api/v1/calendar/birthdays": () => new Promise<never>(() => undefined),
    });
    render();

    expect(await screen.findByRole("status", { name: "Loading Today's events" })).toBeVisible();
  });

  it("says nothing is on today when there are no events and no birthdays", async () => {
    stubApi(server());
    render();

    expect(await screen.findByText("Nothing on today")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Today's events" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Show all birthdays" })).toBeNull();
  });

  it("asks for today in the zone shown, and the birthdays of the coming 7 days", async () => {
    const calls = stubApi(server());
    render();

    await screen.findByText("Nothing on today");
    const query = (path: string) =>
      calls.find((call) => call.path === path)?.query.toString() ?? "";
    expect(query("/api/v1/calendar/occurrences")).toBe(
      "from=2026-12-14&to=2026-12-14&timeZone=Europe%2FWarsaw&outside=true",
    );
    expect(query("/api/v1/calendar/birthdays")).toBe("from=2026-12-14&to=2026-12-20");
  });

  it("lists today's events, each opening its occurrence, without birthdays or other days", async () => {
    stubApi(
      server({
        occurrences: () => [
          diary,
          bensBirthdayItem,
          grandmasBirthdayItem,
          occurrence(),
          swimming,
          // A day the server's list may reach past, which the card leaves out.
          occurrence({
            eventId: GRANDMA_ID,
            title: "Tomorrow's walk",
            start: "2026-12-15T09:00",
            end: "2026-12-15T10:00",
            startsAt: "2026-12-15T08:00:00.000Z",
            endsAt: "2026-12-15T09:00:00.000Z",
          }),
        ],
      }),
    );
    render();

    const rows = await rowsOf("Today's events");
    expect(rows.map((row) => row.textContent)).toEqual([
      "Diary day All day Private",
      "Dentist 10:00 AM – 11:00 AM",
      "Swimming 5:00 PM – 6:00 PM",
    ]);
    expect(rows[1]).toHaveAttribute("href", `/calendar/events/${DENTIST_ID}`);
    expect(rows[2]).toHaveAttribute(
      "href",
      `/calendar/events/${SWIMMING_ID}?at=2026-12-14T17%3A00`,
    );
    expect(rows[0]).toHaveAttribute("href", `/calendar/events/${DIARY_ID}`);
  });

  it("shows an outside calendar's event, which opens in place", async () => {
    const calendarId = "7f0c2a5e-1d3b-4c6a-8e9f-0a1b2c3d4e5f";
    stubApi({
      ...server({}),
      "GET /api/v1/calendar/occurrences": () => ({
        occurrences: [
          {
            kind: "outside",
            id: "concert-1",
            calendarId,
            title: "Christmas concert",
            place: "",
            description: "",
            allDay: false,
            start: "2026-12-14T17:00",
            end: "2026-12-14T18:00",
            timeZone: WARSAW,
            startsAt: "2026-12-14T16:00:00.000Z",
            endsAt: "2026-12-14T17:00:00.000Z",
          },
        ],
      }),
      "GET /api/v1/calendar/outside-calendars": () => ({
        calendars: [
          {
            id: calendarId,
            name: "School",
            colour: "teal",
            private: false,
            hidden: false,
            owner: { memberId: BEN, displayName: "Ben", removed: false },
            lastUpdatedAt: null,
            error: null,
            skippedEvents: 0,
            refreshing: false,
          },
        ],
      }),
    });
    const { user } = render();

    await user.click(await screen.findByRole("button", { name: /^Christmas concert.*School$/ }));
    expect(await screen.findByRole("dialog", { name: "Christmas concert" })).toBeVisible();
  });

  it("shows the next 3 birthdays of the week, each opening its member or event, and Show all", async () => {
    stubApi(server({ occurrences: () => [occurrence()], birthdays: week }));
    const { user, router } = render();

    const birthdays = await rowsOf("Birthdays in the next 7 days");
    expect(birthdays.map((row) => row.textContent)).toEqual([
      "🎂Ben Mon, Dec 14 · Today · Turns 9",
      "🎂Grandma Tue, Dec 15 · Tomorrow · Turns 80",
      "🎂Anna Thu, Dec 17",
    ]);
    expect(birthdays[0]).toHaveAttribute("href", `/members/${BEN}`);
    expect(birthdays[1]).toHaveAttribute("href", `/calendar/events/${GRANDMA_ID}?at=2026-12-15`);
    expect(screen.getByRole("heading", { name: "Birthdays in the next 7 days" })).toBeVisible();

    await user.click(screen.getByRole("link", { name: "Show all birthdays" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/calendar/birthdays");
    });
  });

  it("says nothing is on today above the birthdays when there are no events", async () => {
    stubApi(server({ birthdays: week.slice(1, 2) }));
    render();

    expect(await screen.findByRole("list", { name: "Birthdays in the next 7 days" })).toBeVisible();
    expect(screen.getByText("Nothing on today")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Today's events" })).toBeNull();
  });

  it("says it couldn't load, and shows today's events after Try again", async () => {
    let failing = true;
    stubApi({
      ...server(),
      "GET /api/v1/calendar/occurrences": () =>
        failing ? problem("about:blank", 500) : { occurrences: [occurrence()] },
    });
    const { user } = render();

    expect(await screen.findByText("Today's events couldn't be loaded.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("link", { name: /^Dentist/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("follows a live event that adds one today", async () => {
    let today: readonly CalendarOccurrenceItem[] = [occurrence()];
    stubApi(server({ occurrences: () => today }));
    const live = liveServer();
    render(live.createClient);

    expect(await rowsOf("Today's events")).toHaveLength(1);
    today = [occurrence(), swimming];
    live.send({
      type: calendarEventCreatedEvent.type,
      occurredAt: AT,
      sequence: 1,
      eventId: SWIMMING_ID,
    });

    expect(await screen.findByRole("link", { name: /^Swimming/ })).toBeVisible();
  });

  it("speaks Polish", async () => {
    stubApi(server({ occurrences: () => [diary], birthdays: week.slice(0, 1), language: "pl" }));
    render();

    expect(await screen.findByRole("list", { name: "Dzisiejsze wydarzenia" })).toBeVisible();
    expect(screen.getByRole("link", { name: /^Diary day/ })).toHaveTextContent(
      "Diary day Cały dzień Prywatne",
    );
    expect(screen.getByRole("heading", { name: "Urodziny w najbliższych 7 dniach" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Pokaż wszystkie urodziny" })).toBeVisible();
  });

  it("says the zone it shows times in while the device's differs from the family's", async () => {
    deviceZone = NEW_YORK;
    const calls = stubApi(server({ occurrences: () => [occurrence()] }));
    render();

    // 10:00 in Warsaw is 4:00 AM in New York, still today there.
    expect(await screen.findByRole("link", { name: /^Dentist/ })).toHaveTextContent(
      "Dentist 4:00 AM – 5:00 AM",
    );
    expect(screen.getByText("Times in New York time")).toBeVisible();
    expect(
      calls.find((call) => call.path === "/api/v1/calendar/occurrences")?.query.get("timeZone"),
    ).toBe(NEW_YORK);
  });

  it("says no zone while the device's is the family's", async () => {
    stubApi(server({ occurrences: () => [occurrence()] }));
    render();

    expect(await screen.findByRole("link", { name: /^Dentist/ })).toBeVisible();
    expect(screen.queryByText(/^Times in/)).toBeNull();
  });
});
