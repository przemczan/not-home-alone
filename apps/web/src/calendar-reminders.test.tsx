import {
  calendarReminderSettingsSchema,
  defaultCalendarReminderSettings,
  setOwnRemindersSchema,
  type CalendarEvent,
  type CalendarReminderSettings,
  type EffectiveReminderSource,
  type EventReminderChoice,
  type NotificationSettings,
  type OwnReminders,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calendarSurface } from "./surfaces/calendar/calendar-surface.tsx";
import { renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const EVENT_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const AT = "2026-12-12T10:00:00.000Z";
const WARSAW = "Europe/Warsaw";
const settingsUrl = "/api/v1/calendar/reminder-settings";
const myRemindersUrl = `/api/v1/calendar/events/${EVENT_ID}/my-reminders`;

beforeEach(() => {
  // Today is Monday 14 December 2026, 10:30 in Warsaw. Only Date is faked, so timers still run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T09:30:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The server's answers every screen needs: Anna, a Parent, with edit on the calendar. */
const platform: ApiRoutes = {
  "GET /api/v1/session": () => signedInAs(),
  "GET /api/v1/modules": () => ({
    modules: [{ key: "calendar", on: true, requires: [], permission: "edit" }],
  }),
  "GET /api/v1/members": () => ({ members: [] }),
  "GET /api/v1/calendar/participants": () => ({ participants: [] }),
};

/** The Calendar card of Account › Notifications, by its types' list. */
async function calendarCard(): Promise<HTMLElement> {
  const list = await screen.findByRole("list", { name: "Calendar" });
  const card = list.parentElement;
  if (card === null) throw new Error("The Calendar list has no card.");
  return card;
}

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
  participants: [{ memberId: ANNA, displayName: "Anna", removed: false }],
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

/**
 * The fake server's reminders of the member on the event: their own, which PUT sets and DELETE
 * clears, else what their default gives.
 */
function remindersApi({
  shown = event(),
  kind = "timed",
  own = null,
  fallback = { source: "default", choices: [{ minutesBefore: 60 }] },
}: {
  shown?: CalendarEvent;
  kind?: OwnReminders["kind"];
  own?: EventReminderChoice[] | null;
  fallback?: { source: EffectiveReminderSource; choices: EventReminderChoice[] };
} = {}) {
  let current = own;
  const answer = (): OwnReminders => ({
    own: current,
    kind,
    effective: current === null ? fallback : { source: "own", choices: current },
  });
  return stubApi({
    ...platform,
    "GET /api/v1/calendar/occurrences": () => ({ occurrences: [] }),
    "GET /api/v1/calendar/birthdays": () => ({ birthdays: [] }),
    [`GET /api/v1/calendar/events/${EVENT_ID}`]: () => shown,
    [`GET ${myRemindersUrl}`]: answer,
    [`PUT ${myRemindersUrl}`]: (call) => {
      current = setOwnRemindersSchema.parse(call.body).choices;
      return answer();
    },
    [`DELETE ${myRemindersUrl}`]: () => {
      current = null;
      return answer();
    },
  });
}

async function myReminders(): Promise<HTMLElement> {
  return screen.findByRole("region", { name: "My reminders" });
}

describe("Account › Notifications › calendar reminders", () => {
  const notificationSettings: NotificationSettings = {
    timeZone: WARSAW,
    quietHours: { enabled: false, from: "22:00", to: "07:00" },
    emailAvailability: "available",
    types: [
      {
        type: "calendar.event-reminder",
        moduleKey: "calendar",
        namespace: "calendar",
        labelKey: "notifications.eventReminder.settingsLabel",
        inApp: true,
        push: true,
        email: false,
        emailOffered: true,
      },
    ],
  };

  /** The fake server's default reminders for the member, which a PUT changes and answers. */
  function settingsApi() {
    let settings: CalendarReminderSettings = defaultCalendarReminderSettings;
    return stubApi({
      ...platform,
      "GET /api/v1/notifications/push": () => ({
        vapidPublicKey: "BAECAw",
        sharedDevice: false,
        subscription: null,
      }),
      "GET /api/v1/account/notification-settings": () => notificationSettings,
      [`GET ${settingsUrl}`]: () => settings,
      [`PUT ${settingsUrl}`]: (call) => {
        settings = calendarReminderSettingsSchema.parse(call.body);
        return settings;
      },
    });
  }

  it("shows the member's defaults at the top of the Calendar card", async () => {
    settingsApi();
    renderApp("/account/notifications", [calendarSurface]);

    const card = await calendarCard();
    const timed = await within(card).findByLabelText("Timed events: remind me");
    expect(timed).toHaveDisplayValue("1 hour before");
    expect(
      within(timed)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "None",
      "At start",
      "5 minutes before",
      "10 minutes before",
      "15 minutes before",
      "30 minutes before",
      "1 hour before",
      "2 hours before",
      "1 day before",
      "2 days before",
      "1 week before",
    ]);
    const allDay = within(card).getByLabelText("All-day events: remind me");
    expect(allDay).toHaveDisplayValue("1 day before");
    expect(
      within(allDay)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["None", "On the day", "1 day before", "2 days before", "1 week before"]);
    expect(within(card).getByLabelText("All-day events: at")).toHaveValue("18:00");
    expect(within(card).getByLabelText("Birthdays: remind me")).toHaveDisplayValue("On the day");
    expect(within(card).getByLabelText("Birthdays: at")).toHaveValue("08:00");
    expect(
      within(card).getByText(
        "The times of all-day and birthday reminders follow your own time zone.",
      ),
    ).toBeVisible();
  });

  it("saves changed defaults, None as none, and says so", async () => {
    const calls = settingsApi();
    const { user } = renderApp("/account/notifications", [calendarSurface]);
    const card = await calendarCard();
    const timed = await within(card).findByLabelText("Timed events: remind me");

    await user.selectOptions(timed, "None");
    await user.selectOptions(
      within(card).getByLabelText("All-day events: remind me"),
      "2 days before",
    );
    const allDayTime = within(card).getByLabelText("All-day events: at");
    await user.clear(allDayTime);
    await user.type(allDayTime, "19:30");
    await user.selectOptions(within(card).getByLabelText("Birthdays: remind me"), "None");
    // None has no time to choose.
    expect(within(card).queryByLabelText("Birthdays: at")).toBeNull();
    await user.click(within(card).getByRole("button", { name: "Save reminders" }));

    expect(await screen.findByText("Reminders saved")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT" && call.path === settingsUrl)?.body).toEqual({
      timed: null,
      allDay: { daysBefore: 2, time: "19:30" },
      birthdays: null,
    });
    expect(within(card).getByLabelText("Timed events: remind me")).toHaveDisplayValue("None");
  });
});

describe("My reminders on the event's screen", () => {
  it("shows the default the member gets, without Use my default", async () => {
    remindersApi();
    renderApp(`/calendar/events/${EVENT_ID}`, [calendarSurface]);

    const block = await myReminders();
    expect(await within(block).findByText("Default: 1 hour before")).toBeVisible();
    expect(within(block).getByRole("button", { name: "Change" })).toBeVisible();
    expect(within(block).getByRole("button", { name: "Turn off" })).toBeVisible();
    expect(within(block).queryByRole("button", { name: "Use my default" })).toBeNull();
    expect(within(block).queryByText("Applies to every repeat")).toBeNull();
  });

  it("says None to a member who takes no part and set none", async () => {
    remindersApi({ fallback: { source: "none", choices: [] } });
    renderApp(`/calendar/events/${EVENT_ID}`, [calendarSurface]);

    expect(await within(await myReminders()).findByText("None")).toBeVisible();
  });

  it("sets up to 3 reminders of their own, offering no 4th", async () => {
    const calls = remindersApi();
    const { user } = renderApp(`/calendar/events/${EVENT_ID}`, [calendarSurface]);
    const block = await myReminders();

    await user.click(await within(block).findByRole("button", { name: "Change" }));
    // The editor opens in a FormDialog, starting from the reminders the member gets now.
    const editor = await screen.findByRole("dialog", { name: "Change my reminders" });
    expect(within(editor).getByLabelText("Reminder 1")).toHaveDisplayValue("1 hour before");
    await user.click(within(editor).getByRole("button", { name: "Add a reminder" }));
    await user.click(within(editor).getByRole("button", { name: "Add a reminder" }));
    expect(within(editor).queryByRole("button", { name: "Add a reminder" })).toBeNull();
    await user.selectOptions(within(editor).getByLabelText("Reminder 2"), "1 day before");
    await user.selectOptions(within(editor).getByLabelText("Reminder 3"), "At start");
    await user.click(within(editor).getByRole("button", { name: "Save" }));

    expect(
      await within(block).findByText("Your reminders: 1 hour before, 1 day before, at start"),
    ).toBeVisible();
    const put = calls.find((call) => call.method === "PUT");
    expect(put?.body).toEqual({
      choices: [{ minutesBefore: 60 }, { minutesBefore: 1440 }, { minutesBefore: 0 }],
    });
    expect(put?.query.toString()).toBe("");
    expect(within(block).getByRole("button", { name: "Use my default" })).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Change my reminders" })).toBeNull();
    });
  });

  it("turns the reminders off, then takes the member back to their default", async () => {
    const calls = remindersApi();
    const { user } = renderApp(`/calendar/events/${EVENT_ID}`, [calendarSurface]);
    const block = await myReminders();

    await user.click(await within(block).findByRole("button", { name: "Turn off" }));
    expect(await within(block).findByText("Off")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ choices: [] });
    expect(within(block).queryByRole("button", { name: "Turn off" })).toBeNull();

    await user.click(within(block).getByRole("button", { name: "Use my default" }));
    expect(await within(block).findByText("Default: 1 hour before")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
    await waitFor(() => {
      expect(within(block).queryByRole("button", { name: "Use my default" })).toBeNull();
    });
  });

  it("notes a repeating event's reminders apply to every repeat, at the occurrence shown", async () => {
    const shown = event({
      occurrence: "2026-12-17T10:00",
      start: "2026-12-17T10:00",
      end: "2026-12-17T11:00",
      startsAt: "2026-12-17T09:00:00.000Z",
      endsAt: "2026-12-17T10:00:00.000Z",
      repeat: { unit: "week", interval: 1, weekdays: [4], ends: { kind: "never" } },
    });
    const calls = remindersApi({ shown });
    const { user } = renderApp(`/calendar/events/${EVENT_ID}?at=2026-12-17T10:00`, [
      calendarSurface,
    ]);
    const block = await myReminders();

    expect(await within(block).findByText("Applies to every repeat")).toBeVisible();
    await user.click(within(block).getByRole("button", { name: "Turn off" }));
    await within(block).findByText("Off");
    for (const call of calls.filter((each) => each.path === myRemindersUrl)) {
      expect(call.query.get("occurrence")).toBe("2026-12-17T10:00");
    }
  });

  it("offers a day and a time on an all-day birthday", async () => {
    const shown = event({
      title: "Grandma",
      category: "birthday",
      allDay: true,
      start: "2026-12-18",
      end: "2026-12-18",
      timeZone: null,
      startsAt: null,
      endsAt: null,
    });
    const calls = remindersApi({
      shown,
      kind: "allDay",
      fallback: { source: "birthday", choices: [{ daysBefore: 0, time: "08:00" }] },
    });
    const { user } = renderApp(`/calendar/events/${EVENT_ID}`, [calendarSurface]);
    const block = await myReminders();

    expect(await within(block).findByText("Birthday default: on the day at 08:00")).toBeVisible();
    await user.click(within(block).getByRole("button", { name: "Change" }));
    const editor = await screen.findByRole("dialog", { name: "Change my reminders" });
    const day = within(editor).getByLabelText("Reminder 1");
    expect(
      within(day)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["On the day", "1 day before", "2 days before", "1 week before"]);
    await user.selectOptions(day, "1 week before");
    const time = within(editor).getByLabelText("Reminder 1: at");
    await user.clear(time);
    await user.type(time, "09:15");
    await user.click(within(editor).getByRole("button", { name: "Save" }));

    expect(await within(block).findByText("Your reminders: 1 week before at 09:15")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      choices: [{ daysBefore: 7, time: "09:15" }],
    });
  });
});
