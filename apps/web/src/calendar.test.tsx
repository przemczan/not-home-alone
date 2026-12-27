import {
  calendarEventChangedEvent,
  calendarEvents,
  outsideCalendarChangedEvent,
  type CalendarEvent,
  type CalendarOccurrence,
  type LiveEvent,
  type Member,
  type Permission,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  birthdaysQueryKey,
  calendarEventQueryKey,
  occurrencesQueryKey,
  outsideCalendarsQueryKey,
} from "./api/calendar.ts";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { surfaces } from "./surfaces.ts";
import { calendarSurface } from "./surfaces/calendar/calendar-surface.tsx";
import { renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const EVENT_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const SERIES_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const NEW_SERIES_ID = "61cfa374-8293-4b12-8354-6f708192a3b4";
const AT = "2026-12-12T10:00:00.000Z";
const WARSAW = "Europe/Warsaw";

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

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const members: readonly Member[] = [
  {
    id: ANNA,
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    state: "active",
    colour: "orange",
    customColour: null,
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
    customColour: null,
    avatarUrl: null,
    birthday: null,
  },
];

/** Ben, a Child, as the member signed in. */
const asBen = {
  id: BEN,
  username: "ben",
  displayName: "Ben",
  role: "child",
  isAdmin: false,
} as const;

/** A dentist's appointment on Tuesday 15 December 2026, 10:00–11:00 in Warsaw. */
const event = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: EVENT_ID,
  occurrence: null,
  title: "Dentist",
  description: "",
  place: "",
  placeLink: null,
  category: "appointment",
  private: false,
  ownerId: ANNA,
  participants: [],
  allDay: false,
  start: "2026-12-15T10:00",
  end: "2026-12-15T11:00",
  timeZone: WARSAW,
  startsAt: "2026-12-15T09:00:00.000Z",
  endsAt: "2026-12-15T10:00:00.000Z",
  repeat: null,
  changed: false,
  birthYear: null,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

/** Swimming every Thursday at 17:00 in Warsaw, at its occurrence on 17 December. */
const swimming = (overrides: Partial<CalendarEvent> = {}): CalendarEvent =>
  event({
    id: SERIES_ID,
    occurrence: "2026-12-17T17:00",
    title: "Swimming",
    category: "sport",
    start: "2026-12-17T17:00",
    end: "2026-12-17T18:00",
    startsAt: "2026-12-17T16:00:00.000Z",
    endsAt: "2026-12-17T17:00:00.000Z",
    repeat: { unit: "week", interval: 1, weekdays: [4], ends: { kind: "never" } },
    ...overrides,
  });

function occurrenceOf(shown: CalendarEvent): CalendarOccurrence {
  return {
    kind: "event",
    eventId: shown.id,
    occurrence: shown.occurrence,
    title: shown.title,
    place: shown.place,
    placeLink: shown.placeLink,
    category: shown.category,
    private: shown.private,
    ownerId: shown.ownerId,
    participantIds: shown.participants.map((participant) => participant.memberId),
    repeats: shown.repeat !== null,
    allDay: shown.allDay,
    start: shown.start,
    end: shown.end,
    timeZone: shown.timeZone,
    startsAt: shown.startsAt,
    endsAt: shown.endsAt,
    turns: null,
  };
}

/** The server's answers every screen needs, with the member, their permission and the family's zone. */
function platform(
  permission: Permission = "edit",
  member: Parameters<typeof signedInAs>[0] = {},
  familyZone = WARSAW,
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(member, { name: null, timeZone: familyZone }),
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
    "GET /api/v1/calendar/birthdays": () => ({ birthdays: [] }),
  };
}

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

/** A screen 768px wide or more, where a form opens as a dialog rather than a sheet. */
function showWide() {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    Object.assign(matchMedia(query), { matches: query === "(min-width: 768px)" }),
  );
}

it("is the app's registered surface, after the shopping list", () => {
  expect(surfaces.map((surface) => surface.key).slice(0, 2)).toEqual(["shopping-list", "calendar"]);
  expect(calendarSurface.navIcon).toBe("calendar");
});

describe("the calendar screen", () => {
  it("offers New event to a member with edit", async () => {
    stubApi(platform("edit"));
    renderApp("/calendar", surfaces);
    expect(await screen.findByRole("link", { name: "New event" })).toHaveAttribute(
      "href",
      "/calendar/new",
    );
  });
});

describe("a Child with view", () => {
  it("sees no New event, Edit, Delete nor Share", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/calendar/occurrences": () => ({ occurrences: [occurrenceOf(event())] }),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event(),
    });
    const { user } = renderApp("/calendar?view=list&date=2026-12-15", surfaces);

    await user.click(await screen.findByRole("button", { name: /^Dentist/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Dentist" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "New event" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });
});

describe("the event form", () => {
  it("makes a timed event on its own wall clock, in the family's zone, then shows its day", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/calendar/events": () => Response.json(event(), { status: 201 }),
    });
    const { user, router } = renderApp("/calendar/new", surfaces);

    expect(await screen.findByRole("dialog", { name: "New event" })).toBeVisible();
    await user.type(screen.getByRole("textbox", { name: "Title" }), " Dentist ");
    expect(screen.getByRole("combobox", { name: /^Time zone/ })).toHaveValue(WARSAW);
    const startDate = screen.getByLabelText(/^Start date/);
    await user.clear(startDate);
    await user.type(startDate, "2026-12-17");
    const startTime = screen.getByLabelText(/^Start time/);
    await user.clear(startTime);
    await user.type(startTime, "10:00");
    // The end moved with the start, an hour after it.
    expect(screen.getByLabelText(/^End date/)).toHaveValue("2026-12-17");
    expect(screen.getByLabelText(/^End time/)).toHaveValue("11:00");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "Appointment");
    await user.type(screen.getByRole("textbox", { name: /^Place/ }), "Main St 4");
    await user.click(await screen.findByRole("checkbox", { name: "Ben" }));
    await user.click(screen.getByRole("button", { name: "Make the event" }));

    // Opened by its address alone, it goes on to the calendar at the saved event's day.
    await waitFor(() => {
      expect(router.state.location.href).toBe("/calendar?date=2026-12-15");
    });
    expect(screen.queryByRole("dialog", { name: "New event" })).toBeNull();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      title: "Dentist",
      description: "",
      place: "Main St 4",
      category: "appointment",
      allDay: false,
      start: "2026-12-17T10:00",
      end: "2026-12-17T11:00",
      timeZone: WARSAW,
      participants: [BEN],
      repeat: null,
    });
  });

  it("makes an all-day event with dates alone and no zone", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/calendar/events": () => Response.json(event(), { status: 201 }),
    });
    const { user } = renderApp("/calendar/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Holidays");
    await user.click(screen.getByRole("switch", { name: "All day" }));
    expect(screen.queryByLabelText(/^Start time/)).toBeNull();
    expect(screen.queryByRole("combobox", { name: /^Time zone/ })).toBeNull();
    const startDate = screen.getByLabelText(/^Start date/);
    await user.clear(startDate);
    await user.type(startDate, "2026-12-24");
    const endDate = screen.getByLabelText(/^End date/);
    await user.clear(endDate);
    await user.type(endDate, "2026-12-26");
    await user.click(screen.getByRole("button", { name: "Make the event" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      title: "Holidays",
      description: "",
      place: "",
      category: "event",
      allDay: true,
      start: "2026-12-24",
      end: "2026-12-26",
      participants: [],
      repeat: null,
    });
  });

  it("presets a weekly repeat to the start's weekday and keeps it in step with the start", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/calendar/events": () => Response.json(swimming(), { status: 201 }),
    });
    const { user } = renderApp("/calendar/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Swimming");
    const startDate = screen.getByLabelText(/^Start date/);
    await user.clear(startDate);
    await user.type(startDate, "2026-12-17");
    await user.selectOptions(screen.getByRole("combobox", { name: "Repeat" }), "Weeks");
    const days = within(screen.getByRole("group", { name: "On" }));
    expect(days.getByRole("button", { name: "Thu" })).toHaveAttribute("aria-pressed", "true");
    // The start's weekday stays chosen.
    await user.click(days.getByRole("button", { name: "Thu" }));
    expect(days.getByRole("button", { name: "Thu" })).toHaveAttribute("aria-pressed", "true");
    await user.click(days.getByRole("button", { name: "Mon" }));

    // Friday 18 December: the repeat moves from Thursday to Friday, and keeps Monday.
    await user.clear(startDate);
    await user.type(startDate, "2026-12-18");
    expect(days.getByRole("button", { name: "Thu" })).toHaveAttribute("aria-pressed", "false");
    expect(days.getByRole("button", { name: "Fri" })).toHaveAttribute("aria-pressed", "true");
    expect(days.getByRole("button", { name: "Mon" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Make the event" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      start: expect.stringMatching(/^2026-12-18T/) as unknown,
      repeat: { unit: "week", interval: 1, weekdays: [1, 5], ends: { kind: "never" } },
    });
  });

  it("keeps a monthly repeat on the start's day", async () => {
    stubApi(platform("edit"));
    const { user } = renderApp("/calendar/new", surfaces);

    const startDate = await screen.findByLabelText(/^Start date/);
    await user.clear(startDate);
    await user.type(startDate, "2026-12-17");
    await user.selectOptions(screen.getByRole("combobox", { name: "Repeat" }), "Months");
    const day = screen.getByRole("spinbutton", { name: "Day of the month" });
    expect(day).toHaveValue(17);
    await user.clear(startDate);
    await user.type(startDate, "2026-12-20");
    expect(day).toHaveValue(20);
  });
});

describe("the form dialog", () => {
  it("is a form-width dialog from 768px, in groups, with Cancel before Make the event", async () => {
    showWide();
    stubApi(platform("edit"));
    renderApp("/calendar/new", surfaces);

    const dialog = await screen.findByRole("dialog", { name: "New event" });
    expect(dialog.classList).toContain("w-form");
    expect(document.body.querySelector("[data-vaul-drawer]")).toBeNull();
    const form = within(dialog);
    expect(form.getByRole("textbox", { name: "Title" })).toHaveFocus();
    const when = within(form.getByRole("group", { name: "When" }));
    expect(when.getByRole("switch", { name: "All day" })).toBeVisible();
    expect(when.getByLabelText("Start date")).toBeVisible();
    expect(when.getByLabelText("End time")).toBeVisible();
    expect(when.getByRole("combobox", { name: /^Time zone/ })).toBeVisible();
    expect(when.getByRole("combobox", { name: "Repeat" })).toBeVisible();
    const details = within(form.getByRole("group", { name: "Details" }));
    expect(details.getByRole("combobox", { name: "Category" })).toBeVisible();
    expect(details.getByRole("textbox", { name: /^Place\s*\(optional\)$/ })).toBeVisible();
    expect(details.getByRole("textbox", { name: /^Description\s*\(optional\)$/ })).toBeVisible();
    const who = within(form.getByRole("group", { name: "Who" }));
    expect(who.getByRole("switch", { name: "Private" })).toBeVisible();
    expect(await who.findByRole("checkbox", { name: "Ben" })).toBeVisible();
    const actions = form.getAllByRole("button").slice(-2);
    expect(actions.map((button) => button.textContent)).toEqual(["Cancel", "Make the event"]);
  });

  it("is a bottom sheet under 768px", async () => {
    stubApi(platform("edit"));
    renderApp("/calendar/new", surfaces);

    const sheet = await screen.findByRole("dialog", { name: "New event" });
    expect(sheet.classList).not.toContain("w-form");
    expect(sheet.querySelector("[data-vaul-handle]")).not.toBeNull();
    expect(within(sheet).getByRole("group", { name: "Who" })).toBeVisible();
  });

  it("opens over the calendar at the day and time picked, and goes back to the view on Cancel", async () => {
    stubApi(platform("edit"));
    const { user, router } = renderApp("/calendar?view=week&date=2026-12-17", surfaces);

    await screen.findByRole("heading", { level: 1, name: "Calendar" });
    await act(async () => {
      await router.navigate({ href: "/calendar/new?start=2026-12-17T15:00" });
    });
    const dialog = await screen.findByRole("dialog", { name: "New event" });
    // The calendar page stays under the dialog.
    expect(screen.getByRole("heading", { level: 1, name: "Calendar", hidden: true })).toBeTruthy();
    expect(within(dialog).getByLabelText("Start date")).toHaveValue("2026-12-17");
    expect(within(dialog).getByLabelText("Start time")).toHaveValue("15:00");
    expect(within(dialog).getByLabelText("End time")).toHaveValue("16:00");

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(router.state.location.href).toBe("/calendar?view=week&date=2026-12-17");
    });
    expect(screen.queryByRole("dialog", { name: "New event" })).toBeNull();
  });

  it("tells a member who may only view that they can't make events", async () => {
    stubApi(platform("view", asBen));
    const { user, router } = renderApp("/calendar/new?date=2026-12-17", surfaces);

    const dialog = await screen.findByRole("dialog", { name: "New event" });
    expect(within(dialog).queryByRole("textbox", { name: "Title" })).toBeNull();
    expect(within(dialog).getByRole("alert")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(router.state.location.href).toBe("/calendar?date=2026-12-17");
    });
  });

  it("says at the end, once left, that it is before the start, and focuses it on submit", async () => {
    const calls = stubApi(platform("edit"));
    const { user } = renderApp("/calendar/new?start=2026-12-17T10:00", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Dentist");
    const endTime = screen.getByLabelText("End time");
    await user.clear(endTime);
    await user.type(endTime, "09:30");
    expect(endTime).not.toHaveAttribute("aria-invalid");
    await user.tab();

    const reason = "The event can't end before it starts.";
    expect(endTime).toHaveAttribute("aria-invalid", "true");
    expect(endTime).toHaveAccessibleDescription(reason);
    const endDate = screen.getByLabelText("End date");
    expect(endDate).toHaveAccessibleDescription(reason);
    await user.click(screen.getByRole("button", { name: "Make the event" }));
    expect(endDate).toHaveFocus();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("asks for a title on submit, focusing it", async () => {
    const calls = stubApi(platform("edit"));
    const { user } = renderApp("/calendar/new", surfaces);

    const title = await screen.findByRole("textbox", { name: "Title" });
    await user.click(screen.getByRole("button", { name: "Make the event" }));
    expect(title).toHaveAccessibleDescription("Give the event a title.");
    expect(title).toHaveFocus();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("shows the server's error above the actions and stays open", async () => {
    stubApi({
      ...platform("edit"),
      "POST /api/v1/calendar/events": () => new Response(null, { status: 500 }),
    });
    const { user, router } = renderApp("/calendar/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Dentist");
    await user.click(screen.getByRole("button", { name: "Make the event" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The event couldn't be saved. Try again.");
    expect(alert.closest("[data-slot=form-actions]")).not.toBeNull();
    expect(router.state.location.pathname).toBe("/calendar/new");
  });

  it("edits an event over its screen with Save changes, and closes on Cancel", async () => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event(),
      [`PATCH /api/v1/calendar/events/${EVENT_ID}`]: () => event({ title: "Dentist, moved" }),
    });
    const { user, router } = renderApp(`/calendar/events/${EVENT_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    let dialog = await screen.findByRole("dialog", { name: "Edit the event" });
    // The event's screen stays under the dialog.
    expect(screen.getByRole("heading", { level: 1, name: "Dentist", hidden: true })).toBeTruthy();
    expect(within(dialog).queryByRole("switch", { name: "Private" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Edit the event" })).toBeNull();
    });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    dialog = await screen.findByRole("dialog", { name: "Edit the event" });
    await user.type(within(dialog).getByRole("textbox", { name: "Title" }), ", moved");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Edit the event" })).toBeNull();
    });
    expect(router.state.location.pathname).toBe(`/calendar/events/${EVENT_ID}`);
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      changes: { title: "Dentist, moved" },
    });
  });
});

describe("a repeating event", () => {
  it("moves one occurrence to another day alone, keeping the series' weekdays", async () => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${SERIES_ID}`]: () => swimming(),
      [`PATCH /api/v1/calendar/events/${SERIES_ID}`]: () => swimming(),
    });
    const { user } = renderApp(`/calendar/events/${SERIES_ID}?at=2026-12-17T17:00`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const startDate = screen.getByLabelText(/^Start date/);
    await user.clear(startDate);
    await user.type(startDate, "2026-12-18");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Change a repeating event?" });
    await user.click(within(dialog).getByRole("button", { name: "This event" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "PATCH")).toBe(true);
    });
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      scope: "this",
      occurrence: "2026-12-17T17:00",
      changes: {
        allDay: false,
        start: "2026-12-18T17:00",
        end: "2026-12-18T18:00",
        timeZone: "Europe/Warsaw",
      },
    });
  });

  it.each([
    ["This event", "this"],
    ["This and following", "following"],
    ["All events", "series"],
  ] as const)(
    "saves a change for %s, sending scope %s, then opens what it answers",
    async (choice, scope) => {
      const answered = swimming({ id: NEW_SERIES_ID, title: "Swimming lessons" });
      const calls = stubApi({
        ...platform("edit"),
        [`GET /api/v1/calendar/events/${SERIES_ID}`]: () => swimming(),
        [`PATCH /api/v1/calendar/events/${SERIES_ID}`]: () => answered,
        [`GET /api/v1/calendar/events/${NEW_SERIES_ID}`]: () => answered,
      });
      const { user, router } = renderApp(
        `/calendar/events/${SERIES_ID}?at=2026-12-17T17:00`,
        surfaces,
      );

      await user.click(await screen.findByRole("button", { name: "Edit" }));
      await user.type(screen.getByRole("textbox", { name: "Title" }), " lessons");
      await user.click(screen.getByRole("button", { name: "Save changes" }));
      const dialog = await screen.findByRole("dialog", { name: "Change a repeating event?" });
      await user.click(within(dialog).getByRole("button", { name: choice }));

      expect(
        await screen.findByRole("heading", { level: 1, name: "Swimming lessons" }),
      ).toBeVisible();
      expect(router.state.location.pathname).toBe(`/calendar/events/${NEW_SERIES_ID}`);
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
        scope,
        occurrence: "2026-12-17T17:00",
        changes: { title: "Swimming lessons" },
      });
    },
  );

  it.each([
    ["This event", "this"],
    ["This and following", "following"],
    ["All events", "series"],
  ] as const)("deletes %s once asked, sending scope %s", async (choice, scope) => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${SERIES_ID}`]: () => swimming(),
      [`DELETE /api/v1/calendar/events/${SERIES_ID}`]: () => new Response(null, { status: 204 }),
    });
    const { user, router } = renderApp(
      `/calendar/events/${SERIES_ID}?at=2026-12-17T17:00`,
      surfaces,
    );

    expect(await screen.findByText("Every week on Thu")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete a repeating event?" });
    await user.click(within(dialog).getByRole("button", { name: choice }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/calendar");
    });
    const deletes = calls.filter((call) => call.method === "DELETE");
    expect(deletes.map((call) => call.query.toString())).toEqual([
      new URLSearchParams({ scope, occurrence: "2026-12-17T17:00" }).toString(),
    ]);
  });

  it("deletes an event that doesn't repeat once confirmed", async () => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event(),
      [`DELETE /api/v1/calendar/events/${EVENT_ID}`]: () => new Response(null, { status: 204 }),
    });
    const { user, router } = renderApp(`/calendar/events/${EVENT_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete the event?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete the event" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/calendar");
    });
    expect(calls.find((call) => call.method === "DELETE")?.query.toString()).toBe("");
  });
});

describe("the event's screen", () => {
  it("shows its details, with removed members marked, and Share for the owner's private event", async () => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () =>
        event({
          private: true,
          place: "Main St 4",
          participants: [
            { memberId: ANNA, displayName: "Anna", removed: false },
            { memberId: BEN, displayName: "Cleo", removed: true },
          ],
        }),
      [`POST /api/v1/calendar/events/${EVENT_ID}/share`]: () => event(),
    });
    const { user } = renderApp(`/calendar/events/${EVENT_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Dentist" })).toBeVisible();
    expect(screen.getByText("Private")).toBeVisible();
    expect(screen.getByText("Main St 4")).toBeVisible();
    expect(screen.getByText("Appointment")).toBeVisible();
    expect(screen.getByText("Warsaw")).toBeVisible();
    expect(screen.getByText("Cleo (removed)")).toBeVisible();
    expect(screen.getByText(/^Dec 15, 2026, 10:00\D+11:00/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Share" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    });
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("says which assistant changed it", async () => {
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () =>
        event({ changedThrough: { id: "c2", name: "Claude", memberId: ANNA } }),
    });
    renderApp(`/calendar/events/${EVENT_ID}`, surfaces);

    expect(await screen.findByText("Changed by Anna through Claude")).toBeVisible();
  });

  it("shows an all-day event as dates", async () => {
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () =>
        event({
          allDay: true,
          start: "2026-12-24",
          end: "2026-12-26",
          timeZone: null,
          startsAt: null,
          endsAt: null,
        }),
    });
    renderApp(`/calendar/events/${EVENT_ID}`, surfaces);
    expect(await screen.findByText(/^Dec 24\D+26, 2026, all day$/)).toBeVisible();
  });

  it("notes the device's zone when it isn't the family's, and switches to family time", async () => {
    deviceZone = "America/New_York";
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event(),
    });
    const { user } = renderApp(`/calendar/events/${EVENT_ID}`, surfaces);

    // 10:00 in Warsaw is 4:00 in New York.
    expect(await screen.findByText(/^Dec 15, 2026, 4:00\D+5:00/)).toBeVisible();
    const familyTime = screen.getByRole("switch", { name: "Show family time" });
    expect(familyTime).not.toBeChecked();
    expect(familyTime).toHaveAccessibleDescription("Times in New York time");

    await user.click(familyTime);
    expect(await screen.findByText(/^Dec 15, 2026, 10:00\D+11:00/)).toBeVisible();
    expect(familyTime).toHaveAccessibleDescription("Times in Warsaw time");
    // Back to the device's time, as the choice outlives the screen.
    await user.click(familyTime);
    expect(await screen.findByText(/^Dec 15, 2026, 4:00\D+5:00/)).toBeVisible();
  });

  it("refetches the event when a live event says it changed", async () => {
    let shown = event();
    const server = liveServer();
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => shown,
    });
    renderApp(`/calendar/events/${EVENT_ID}`, surfaces, server.createClient);

    expect(await screen.findByRole("heading", { level: 1, name: "Dentist" })).toBeVisible();
    shown = event({ title: "Dentist, moved" });
    server.send({
      type: calendarEventChangedEvent.type,
      occurredAt: AT,
      sequence: 1,
      eventId: EVENT_ID,
    });

    expect(await screen.findByRole("heading", { level: 1, name: "Dentist, moved" })).toBeVisible();
    expect(
      calls.filter((call) => call.path === `/api/v1/calendar/events/${EVENT_ID}`),
    ).toHaveLength(2);
  });
});

describe("an event's place as a family place", () => {
  const SCHOOL = "72d0b485-93a4-4c23-9465-708192a3b4c5";
  const HOME = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
  const schoolLink = {
    state: "available",
    module: "location",
    itemId: SCHOOL,
    title: "School",
    path: `/location/places/${SCHOOL}`,
  } as const;

  /** The calendar with edit, and the module offering the family's places open as given. */
  function withPlaces(places: "view" | "none" | "off"): ApiRoutes {
    return {
      ...platform("edit"),
      "GET /api/v1/modules": () => ({
        modules: [
          { key: "calendar", on: true, requires: [], permission: "edit" },
          {
            key: "location",
            on: places !== "off",
            requires: [],
            permission: places === "off" ? "view" : places,
          },
        ],
      }),
      "GET /api/v1/location/places": () => ({
        places: [
          {
            id: HOME,
            name: "Home",
            latitude: 52.25,
            longitude: 21.03,
            radiusM: 100,
            icon: "home",
            createdBy: ANNA,
          },
          {
            id: SCHOOL,
            name: "School",
            latitude: 52.2,
            longitude: 21.0,
            radiusM: 150,
            icon: "school",
            createdBy: ANNA,
          },
        ],
      }),
    };
  }

  it("sends a family place picked as its link, with the place's text empty", async () => {
    const calls = stubApi({
      ...withPlaces("view"),
      "POST /api/v1/calendar/events": () =>
        Response.json(event({ placeLink: schoolLink }), { status: 201 }),
    });
    const { user } = renderApp("/calendar/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Dentist");
    // Written first, then picked: only the place picked is sent.
    await user.type(screen.getByRole("textbox", { name: /^Place/ }), "Main St 4");
    await user.click(screen.getByRole("radio", { name: "Family place" }));
    const picker = await screen.findByRole("combobox", { name: /^Place/ });
    await waitFor(() => {
      expect(within(picker).getByRole("option", { name: "School" })).toBeInTheDocument();
    });
    await user.selectOptions(picker, "School");
    await user.click(screen.getByRole("button", { name: "Make the event" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      place: "",
      placeLink: { module: "location", itemId: SCHOOL },
    });
  });

  it.each([
    { state: "has none on it", places: "none" as const },
    { state: "is switched off", places: "off" as const },
  ])("offers only the written place while the module of places $state", async ({ places }) => {
    stubApi(withPlaces(places));
    renderApp("/calendar/new", surfaces);

    expect(await screen.findByRole("textbox", { name: /^Place/ })).toBeVisible();
    expect(screen.queryByRole("radiogroup", { name: "Place given as" })).toBeNull();
  });

  it("edits an event with a family place starting on it, and writes a place instead", async () => {
    const calls = stubApi({
      ...withPlaces("view"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event({ placeLink: schoolLink }),
      [`PATCH /api/v1/calendar/events/${EVENT_ID}`]: () => event({ place: "Main St 4" }),
    });
    const { user } = renderApp(`/calendar/events/${EVENT_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit the event" });
    expect(within(dialog).getByRole("radio", { name: "Family place" })).toBeChecked();
    await waitFor(() => {
      expect(within(dialog).getByRole("combobox", { name: /^Place/ })).toHaveValue(SCHOOL);
    });
    await user.click(within(dialog).getByRole("radio", { name: "Write it" }));
    await user.type(within(dialog).getByRole("textbox", { name: /^Place/ }), "Main St 4");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "PATCH")).toBe(true);
    });
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      changes: { place: "Main St 4", placeLink: null },
    });
  });

  it("keeps a family place the member can't open, shown as such, until cleared", async () => {
    const calls = stubApi({
      ...withPlaces("off"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () =>
        event({ placeLink: { state: "switched-off", module: "location" } }),
      [`PATCH /api/v1/calendar/events/${EVENT_ID}`]: () => event(),
    });
    const { user } = renderApp(`/calendar/events/${EVENT_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit the event" });
    expect(within(dialog).getByText(/switched off/)).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Clear" }));
    // With no picker offered, the place is written again.
    expect(within(dialog).getByRole("textbox", { name: /^Place/ })).toHaveValue("");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "PATCH")).toBe(true);
    });
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      changes: { placeLink: null },
    });
  });

  it("shows a family place on the event's screen as a link to it", async () => {
    stubApi({
      ...withPlaces("view"),
      [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => event({ placeLink: schoolLink }),
    });
    renderApp(`/calendar/events/${EVENT_ID}`, surfaces);

    expect(await screen.findByRole("link", { name: /School/ })).toHaveAttribute(
      "href",
      `/location/places/${SCHOOL}`,
    );
  });
});

describe("the surface's live queries", () => {
  it.each(
    calendarEvents
      .map((definition) => definition.type)
      .filter(
        (type) => !type.startsWith("calendar.comment-") && !type.startsWith("calendar.outside-"),
      ),
  )("%s makes the lists and that event out of date", (type) => {
    const queriesOf = calendarSurface.liveQueries?.[type];
    expect(queriesOf?.({ occurredAt: AT, sequence: 4, type, eventId: EVENT_ID })).toEqual([
      occurrencesQueryKey,
      birthdaysQueryKey,
      calendarEventQueryKey(EVENT_ID),
    ]);
  });

  it("makes the outside calendars and the lists out of date when an outside calendar changes", () => {
    const { type } = outsideCalendarChangedEvent;
    const queriesOf = calendarSurface.liveQueries?.[type];
    expect(queriesOf?.({ occurredAt: AT, sequence: 4, type })).toEqual([
      outsideCalendarsQueryKey,
      occurrencesQueryKey,
    ]);
  });

  it("refetches the lists alone for an event it can't read", () => {
    const queriesOf = calendarSurface.liveQueries?.[calendarEventChangedEvent.type];
    expect(
      queriesOf?.({
        occurredAt: AT,
        sequence: 4,
        type: calendarEventChangedEvent.type,
        eventId: "not-an-id",
      }),
    ).toEqual([occurrencesQueryKey, birthdaysQueryKey]);
  });
});
