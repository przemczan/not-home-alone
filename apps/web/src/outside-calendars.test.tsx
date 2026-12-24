import {
  outsideCalendarChangedEvent,
  type LiveEvent,
  type OutsideCalendar,
  type Permission,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { calendarSurface } from "./surfaces/calendar/calendar-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const listUrl = "/api/v1/calendar/outside-calendars";
const LINK = "https://school.example/secret.ics";

/** Ben's calendar, shared with the family. */
const school: OutsideCalendar = {
  id: "7f0c2a5e-1d3b-4c6a-8e9f-0a1b2c3d4e5f",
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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T09:30:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Anna, a Parent who isn't an admin, with the calendars listed. */
const platform = (
  calendars: () => readonly OutsideCalendar[],
  permission: Permission = "edit",
): ApiRoutes => ({
  "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
  "GET /api/v1/modules": () => ({
    modules: [{ key: "calendar", on: true, requires: [], permission }],
  }),
  "GET /api/v1/members": () => ({ members: [] }),
  "GET /api/v1/calendar/feed-link": () => ({ link: null }),
  [`GET ${listUrl}`]: () => ({ calendars: calendars() }),
});

function open(createClient?: LiveUpdatesClientFactory) {
  return renderApp("/calendar/settings", [calendarSurface], createClient);
}

async function section(): Promise<HTMLElement> {
  return screen.findByRole("region", { name: "Outside calendars" });
}

describe("Calendar settings › Outside calendars", () => {
  it("adds one, never shows its link again, and announces how its first update ended", async () => {
    let calendars: readonly OutsideCalendar[] = [];
    let refuse = true;
    let callbacks: LiveUpdatesCallbacks | undefined;
    const added: OutsideCalendar = {
      ...school,
      owner: { memberId: ANNA, displayName: "Anna", removed: false },
      lastUpdatedAt: null,
      refreshing: true,
    };
    const calls = stubApi({
      ...platform(() => calendars),
      [`POST ${listUrl}`]: () => {
        if (refuse) return problem("/problems/outside-calendar-link-not-allowed", 400);
        calendars = [added];
        return Response.json(added, { status: 201 });
      },
    });
    const { user, queryClient } = open((given) => {
      callbacks = given;
      return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
    });

    await user.click(
      await within(await section()).findByRole("button", { name: "Add a calendar" }),
    );
    const form = await screen.findByRole("dialog", { name: "Add a calendar" });
    await user.click(within(form).getByRole("button", { name: "Add the calendar" }));
    expect(within(form).getByText("Paste the calendar's link.")).toBeVisible();
    expect(within(form).getByText("Give the calendar a name.")).toBeVisible();

    const link = within(form).getByLabelText("iCal link");
    await user.click(link);
    await user.paste(LINK);
    await user.click(within(form).getByLabelText("Name, such as School"));
    await user.paste("School");
    await user.click(within(form).getByRole("button", { name: "Add the calendar" }));
    await waitFor(() => {
      expect(link).toHaveAccessibleDescription(/^Use a link that starts with https/);
    });
    expect(link).toHaveFocus();

    refuse = false;
    await user.click(within(form).getByRole("button", { name: "Add the calendar" }));
    expect(await within(await section()).findByText("Getting its events")).toBeVisible();
    expect(calls.findLast((call) => call.method === "POST")?.body).toEqual({
      link: LINK,
      name: "School",
      colour: "teal",
      private: false,
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.innerHTML).not.toContain("secret.ics");
    await waitFor(() => {
      expect(queryClient.getMutationCache().getAll()).toEqual([]);
    });

    calendars = [{ ...added, refreshing: false, lastUpdatedAt: "2026-12-14T09:30:00.000Z" }];
    const live: LiveEvent = {
      type: outsideCalendarChangedEvent.type,
      occurredAt: "2026-12-14T09:30:00.000Z",
      sequence: 1,
    };
    act(() => {
      callbacks?.onEvent(live);
    });
    expect(await screen.findByText(/^School: Updated today at/)).toHaveAttribute("role", "status");
  });

  it("says why an update failed, keeps the last one's time, and offers what the member may do", async () => {
    let calendars: readonly OutsideCalendar[] = [{ ...school, error: "not-found" }];
    const calls = stubApi({
      ...platform(() => calendars),
      [`DELETE ${listUrl}/${school.id}`]: () => {
        calendars = [];
        return new Response(null, { status: 204 });
      },
    });
    const { user } = open();

    const row = await within(await section()).findByRole("listitem");
    for (const text of [
      "Shared with the family · added by Ben",
      /^Last updated today at \d+:00.AM$/,
      "Nothing is at its link any more",
      "Ask Ben, who added it, to replace the link.",
      "Its events from then still show.",
    ]) {
      expect(within(row).getByText(text)).toBeVisible();
    }

    await user.click(within(row).getByRole("button", { name: "Actions for School" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Refresh now",
      "Edit the calendar",
      "Remove the calendar",
    ]);

    await user.click(screen.getByRole("menuitem", { name: "Remove the calendar" }));
    const confirmation = await screen.findByRole("dialog", { name: "Remove School?" });
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    await user.click(within(confirmation).getByRole("button", { name: "Remove the calendar" }));
    expect(await screen.findByText("See other calendars here")).toBeVisible();
  });

  it("offers a member with only view nothing to change", async () => {
    stubApi(platform(() => [school], "view"));
    open();

    const region = await section();
    expect(await within(region).findByText("School")).toBeVisible();
    expect(within(region).queryByRole("button")).toBeNull();
  });
});
