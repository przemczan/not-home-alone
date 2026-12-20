import type {
  HistoryDays,
  HistoryPosition,
  LocationMap,
  LocationMember,
  LocationSharing,
  Member,
  MemberColour,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { localDay } from "./shell/format-moment.ts";
import { locationSurface } from "./surfaces/location/location-surface.tsx";
import type { MapViewProps } from "./surfaces/location/map-view.ts";
import { renderApp, signedInAs, stubApi, type ApiCall, type ApiRoutes } from "./test-app.tsx";

/** Whether the stand-in map fails to load. */
const mapLoad = vi.hoisted(() => ({ fails: false }));

// jsdom draws no WebGL: the map stands in as its markers, each a button, the caller's dot and its
// path's length; or as what it shows when it failed to load.
vi.mock("./surfaces/location/maplibre-map.tsx", () => ({
  MaplibreMap: ({
    markers,
    you,
    path,
    selectedId,
    onSelect,
    label,
    attribution,
    loadFailed,
    attempt = 0,
  }: MapViewProps) => (
    <div role="region" aria-label={label}>
      {mapLoad.fails && attempt === 0 && loadFailed}
      {attempt > 0 && <p>{`Drawn again, try ${String(attempt)}`}</p>}
      <p>{attribution}</p>
      {you !== undefined && <p>{you.muted ? "Your grey dot" : `Your ${you.colour} dot`}</p>}
      {markers.map((marker) => (
        <button
          key={marker.id}
          type="button"
          aria-label={`Marker ${marker.name}`}
          aria-pressed={marker.id === selectedId}
          onClick={() => onSelect?.(marker.id)}
        >
          {marker.faded?.label}
        </button>
      ))}
      {path !== undefined && <p>{`Path of ${String(path.coordinates.length)} positions`}</p>}
    </div>
  ),
}));

/**
 * Mid-afternoon on the viewer's clock, so every position below falls on the same day: run just
 * after midnight, a time 33 minutes back would read "Yesterday, …".
 */
const NOW = new Date(2026, 11, 14, 15, 0);

beforeEach(() => {
  // Only the clock: the user events still run on real timers.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  mapLoad.fails = false;
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const TOMEK = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const EWA = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const JAN = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const OLA = "4fad8152-6071-4f90-a132-4d5e6f708192";
const SCHOOL = "50be9263-7182-4a01-b243-5e6f708192a3";
const MINUTE_MS = 60 * 1000;

function member(id: string, displayName: string, role: Member["role"], colour: MemberColour) {
  return {
    id,
    username: displayName.toLowerCase(),
    displayName,
    role,
    isAdmin: id === ANNA,
    state: "active",
    colour,
    customColour: null,
    avatarUrl: null,
    birthday: null,
  } satisfies Member;
}

const members: readonly Member[] = [
  member(ANNA, "Anna", "parent", "teal"),
  member(TOMEK, "Tomek", "parent", "blue"),
  member(EWA, "Ewa", "parent", "orange"),
  member(JAN, "Jan", "child", "green"),
  member(OLA, "Ola", "child", "pink"),
];

const minutesAgo = (minutes: number): string =>
  new Date(NOW.getTime() - minutes * MINUTE_MS).toISOString();
const shortTime = (iso: string): string =>
  new Intl.DateTimeFormat("en", { timeStyle: "short" }).format(new Date(iso));

/** Anna's map (2.1): Ola at School, Jan's location off, Tomek's phone silent, Ewa paused. */
const family: readonly LocationMember[] = [
  {
    memberId: TOMEK,
    isYou: false,
    state: "sharing",
    latest: {
      latitude: 52.23,
      longitude: 21.01,
      accuracyM: 35,
      recordedAt: minutesAgo(180),
      batteryPercent: 9,
      placeName: { kind: "near", road: "Marszałkowska", area: null },
    },
  },
  {
    memberId: OLA,
    isYou: false,
    state: "sharing",
    latest: {
      latitude: 52.2,
      longitude: 21.0,
      accuracyM: 20,
      recordedAt: minutesAgo(3),
      batteryPercent: 64,
      placeName: { kind: "place", placeId: SCHOOL, name: "School" },
    },
  },
  {
    memberId: EWA,
    isYou: false,
    state: "paused",
    pausedUntil: new Date(NOW.getTime() + 60 * MINUTE_MS).toISOString(),
  },
  {
    memberId: JAN,
    isYou: false,
    state: "location-off",
    latest: {
      latitude: 52.18,
      longitude: 21.02,
      accuracyM: 50,
      recordedAt: minutesAgo(33),
      batteryPercent: 40,
      placeName: { kind: "near", road: "Puławska", area: "Mokotów" },
    },
  },
  // The caller: their own dot, never a marker nor a row.
  {
    memberId: ANNA,
    isYou: true,
    state: "sharing",
    latest: {
      latitude: 52.25,
      longitude: 21.03,
      accuracyM: 10,
      recordedAt: minutesAgo(1),
      batteryPercent: 88,
      placeName: null,
    },
  },
];

const readyMap: LocationMap = {
  source: "map-file",
  ready: true,
  attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
  style: { document: { version: 8, sources: {}, layers: [] } },
  googleMapsInPlayApp: false,
};

function locationApi({
  location = family,
  map = readyMap,
  admin = true,
  historyDays = 7,
  history = () => [],
}: {
  readonly location?: readonly LocationMember[];
  readonly map?: LocationMap;
  readonly admin?: boolean;
  readonly historyDays?: HistoryDays;
  readonly history?: (call: ApiCall) => readonly HistoryPosition[];
} = {}): ApiRoutes {
  return {
    "GET /api/v1/session": () =>
      signedInAs(
        admin ? {} : { id: TOMEK, username: "tomek", displayName: "Tomek", isAdmin: false },
      ),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: true, requires: [], permission: "edit" }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/location/members": () => ({ members: location }),
    "GET /api/v1/location/map": () => map,
    "GET /api/v1/location/sharing": (): LocationSharing => ({
      shareWith: [],
      pausedUntil: null,
      stopped: false,
      temporaryShares: [],
      checkInRecipients: [],
      noticeShown: true,
      historyDays,
      membersWithAccess: [],
    }),
    "PUT /api/v1/location/watching": () => new Response(null, { status: 204 }),
    [`GET /api/v1/location/members/${OLA}/history`]: (call) => ({ positions: history(call) }),
  };
}

const watchingBody = z.strictObject({ memberIds: z.array(z.string()) });

const watched = (calls: readonly ApiCall[]) =>
  calls
    .filter((call) => call.method === "PUT" && call.path === "/api/v1/location/watching")
    .map((call) => watchingBody.parse(call.body).memberIds.toSorted());

describe("the family map", () => {
  it("lists who shares with the caller, newest first, with their state and battery", async () => {
    const calls = stubApi(locationApi());
    renderApp("/location", [locationSurface]);

    const list = await screen.findByRole("list", { name: "Sharing with you" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((row) => within(row).getByText(/^(Ola|Jan|Tomek)$/).textContent)).toEqual([
      "Ola",
      "Jan",
      "Tomek",
    ]);
    const ola = rows[0]!;
    const jan = rows[1]!;
    const tomek = rows[2]!;
    expect(within(ola).getByRole("link")).toHaveAttribute("href", `/location?member=${OLA}`);
    expect(within(ola).getByText("At School")).toBeVisible();
    expect(within(ola).getByText("3 min ago")).toBeVisible();
    expect(within(ola).getByText("64%")).toBeVisible();

    // Location off: the time of the last position, no battery.
    expect(within(jan).getByText("Location off")).toBeVisible();
    expect(within(jan).getByText(shortTime(family[3]!.latest!.recordedAt))).toBeVisible();
    expect(within(jan).queryByText("40%")).toBeNull();

    // A silent phone: "Last seen", the time, and the battery in the warning colour.
    expect(within(tomek).getByText("Last seen 3 h ago")).toBeVisible();
    expect(within(tomek).getByText("9%")).toHaveClass("text-warning-foreground");

    // Paused: under "Not on the map", with no marker.
    const notOnMap = screen.getByRole("list", { name: "Not on the map" });
    expect(within(notOnMap).getByText("Ewa")).toBeVisible();
    expect(within(notOnMap).getByText(/^Paused until /)).toBeVisible();
    expect(screen.getByText("3 on the map")).toBeInTheDocument();

    // The map: a marker each for those on it, greyed with why; the caller as their own dot.
    const map = await screen.findByRole("region", { name: "Family map" });
    // The attribution the map's answer gives, as the stand-in shows it: its HTML as text.
    expect(within(map).getByText(/© OpenStreetMap/)).toBeVisible();
    expect(
      within(map)
        .getAllByRole("button")
        .map((marker) => marker.getAttribute("aria-label")),
    ).toEqual(["Marker Ola", "Marker Jan", "Marker Tomek"]);
    expect(within(map).getByText("Your teal dot")).toBeVisible();
    expect(within(map).getByRole("button", { name: "Marker Jan" })).toHaveTextContent(
      `Location off · ${shortTime(family[3]!.latest!.recordedAt)}`,
    );
    expect(within(map).getByRole("button", { name: "Marker Tomek" })).toHaveTextContent("3 h ago");

    // The server is told whom the open map shows.
    await waitFor(() => {
      expect(watched(calls)).toContainEqual([TOMEK, JAN, OLA].toSorted());
    });
  });

  it("opens a member's card from the list, the map or a link, and goes back to the list", async () => {
    stubApi(locationApi());
    const { user, router } = renderApp(`/location?member=${OLA}`, [locationSurface]);

    const card = await screen.findByRole("region", { name: "Sharing with you" });
    expect(within(card).getByRole("heading", { level: 3, name: "Ola" })).toBeVisible();
    expect(within(card).getByText("At School")).toBeVisible();
    expect(within(card).getByText(/^Updated 3 min ago · /)).toBeVisible();
    expect(within(card).getByText("20 m")).toBeVisible();
    expect(within(card).getByText("64%")).toBeVisible();
    expect(await within(card).findByText("7 days")).toBeVisible();
    expect(within(card).getByRole("link", { name: "History" })).toHaveAttribute(
      "href",
      `/location/members/${OLA}/history`,
    );
    expect(
      within(card).getByText("Accuracy is how far the real spot may be from the marker."),
    ).toBeVisible();
    expect(await screen.findByRole("button", { name: "Marker Ola" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(within(card).getByRole("link", { name: "Back to the list" }));
    expect(await screen.findByRole("list", { name: "Sharing with you" })).toBeVisible();
    expect(router.state.location.search).toEqual({});

    // A marker opens the card too.
    await user.click(screen.getByRole("button", { name: "Marker Jan" }));
    expect(await screen.findByRole("heading", { level: 3, name: "Jan" })).toBeVisible();
    expect(router.state.location.search).toEqual({ member: JAN });
    // A Child's location off: the warning, the last time seen, no facts.
    const alert = screen.getByText("Jan's location is off").closest("[role]");
    expect(alert).toHaveTextContent(
      `Jan's phone stopped sending its location. Every Parent was told. Last seen at ${shortTime(family[3]!.latest!.recordedAt)}.`,
    );
    expect(screen.getByText(/^Last seen 33 min ago · /)).toBeVisible();
    expect(screen.queryByText("Accuracy")).toBeNull();
    // "Locate now" stays: the phone may answer once location is back (design 2.2).
    expect(screen.getByRole("button", { name: "Locate now" })).toBeEnabled();

    // And a row.
    await user.click(screen.getByRole("link", { name: "Back to the list" }));
    await user.click(await screen.findByRole("link", { name: /^Tomek/ }));
    expect(await screen.findByRole("heading", { level: 3, name: "Tomek" })).toBeVisible();
    expect(screen.getByText(/^Last seen 3 h ago · /)).toBeVisible();
  });

  it("tells anyone, not only an admin, how long the family keeps history", async () => {
    const calls = stubApi(locationApi({ admin: false, historyDays: 1 }));
    renderApp(`/location?member=${OLA}`, [locationSurface]);

    const card = await screen.findByRole("region", { name: "Sharing with you" });
    expect(await within(card).findByText("1 day")).toBeVisible();
    expect(calls.some((call) => call.path === "/api/v1/location/settings")).toBe(false);
  });

  it("says a family keeping only the newest position has no history to show", async () => {
    stubApi(locationApi({ historyDays: 0 }));
    renderApp(`/location?member=${OLA}`, [locationSurface]);

    const card = await screen.findByRole("region", { name: "Sharing with you" });
    expect(await within(card).findByText("Newest only")).toBeVisible();
  });

  it("invites the caller to share when nobody shares with them yet", async () => {
    stubApi(locationApi({ location: [] }));
    renderApp("/location", [locationSurface]);

    expect(await screen.findByText("Nobody shares their location with you yet")).toBeVisible();
    expect(
      screen.getByText(
        "When someone in the family shares with you, they show here and on the map.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Share my location" })).toHaveAttribute(
      "href",
      "/location/sharing",
    );
    expect(screen.queryByRole("list", { name: "Sharing with you" })).toBeNull();
  });

  it("asks an admin to set up the map before there is one", async () => {
    stubApi(locationApi({ map: { ...readyMap, ready: false, style: null } }));
    renderApp("/location", [locationSurface]);

    expect(await screen.findByRole("heading", { name: "Set up the family's map" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Set up the map" })).toHaveAttribute(
      "href",
      "/location/settings",
    );
    // The members still show in the list.
    expect(await screen.findByRole("list", { name: "Sharing with you" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Family map" })).toBeNull();
  });

  it.each([
    {
      who: "an admin",
      admin: true,
      says: "The family's map file didn't load. The list still shows where everyone is.",
    },
    {
      who: "anyone else",
      admin: false,
      says: "Try again later, or ask an admin to check the map.",
    },
  ])("tells $who when the map couldn't load, and draws it again", async ({ admin, says }) => {
    mapLoad.fails = true;
    stubApi(locationApi({ admin }));
    const { user } = renderApp("/location", [locationSurface]);

    expect(await screen.findByRole("heading", { name: "The map couldn't load" })).toBeVisible();
    expect(screen.getByText(says)).toBeVisible();
    expect(
      screen
        .queryAllByRole("link", { name: "Map settings" })
        .map((link) => link.getAttribute("href")),
    ).toEqual(admin ? ["/location/settings"] : []);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Drawn again, try 1")).toBeVisible();
    // The list still shows where everyone is.
    expect(await screen.findByRole("list", { name: "Sharing with you" })).toBeVisible();
  });

  it("tells anyone else the map isn't set up yet, without reading the family's settings", async () => {
    const calls = stubApi(
      locationApi({ admin: false, map: { ...readyMap, ready: false, style: null } }),
    );
    renderApp("/location", [locationSurface]);

    expect(await screen.findByRole("heading", { name: "The map isn't set up yet" })).toBeVisible();
    expect(screen.getByText("An admin picks the area it covers.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Set up the map" })).toBeNull();
    expect(calls.some((call) => call.path === "/api/v1/location/settings")).toBe(false);
  });
});

/** Today at `hours:minutes` on the viewer's clock. */
function todayAt(hours: number, minutes: number): string {
  return new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate(), hours, minutes).toISOString();
}

function at(time: string, latitude: number, longitude = 21.0): HistoryPosition {
  return { recordedAt: time, latitude, longitude, accuracyM: 15 };
}

/**
 * Ola's day: home at 07:10, on her way at 07:41, at school from 08:05 (a fix every 15 minutes),
 * off again at 12:40, then nothing shared until 14:32.
 */
const olasDay: readonly HistoryPosition[] = [
  at(todayAt(7, 10), 52.25),
  at(todayAt(7, 41), 52.23),
  ...Array.from({ length: 18 }, (_, index) => at(todayAt(8, 5 + index * 15), 52.2)),
  at(todayAt(12, 40), 52.21),
  at(todayAt(14, 32), 52.22),
];

describe("a member's history", () => {
  it("shows the day's timeline, newest first, with its stops and gaps, and the path", async () => {
    const calls = stubApi(locationApi({ history: () => olasDay }));
    renderApp(`/location/members/${OLA}/history`, [locationSurface]);

    expect(await screen.findByRole("heading", { level: 1, name: "Ola's history" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Map" })).toHaveAttribute("href", "/location");
    expect(screen.getByRole("heading", { level: 2, name: /^Today, / })).toBeVisible();
    expect(await screen.findByText("History is kept 7 days.")).toBeVisible();

    const timeline = await screen.findByRole("list", { name: "Timeline" });
    expect(
      within(timeline)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      `${shortTime(todayAt(14, 32))}Newest position`,
      `Not shared with you ${shortTime(todayAt(12, 40))} to ${shortTime(todayAt(14, 32))}`,
      `${shortTime(todayAt(12, 40))}Moving again`,
      `${shortTime(todayAt(8, 5))}Stopped`,
      `${shortTime(todayAt(7, 10))}First position today`,
    ]);
    expect(screen.getByText("Times Ola didn't share with you aren't shown.")).toBeVisible();
    expect(await screen.findByText(`Path of ${String(olasDay.length)} positions`)).toBeVisible();
    expect(screen.getByRole("button", { name: "Marker Ola" })).toBeVisible();

    // The day runs from the viewer's midnight to the next.
    const now = new Date();
    const asked = calls.find((call) => call.path.endsWith("/history"));
    expect(asked?.query.get("from")).toBe(
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString(),
    );
    expect(asked?.query.get("to")).toBe(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString(),
    );
  });

  it("goes a day back and on again, never past today", async () => {
    const calls = stubApi(locationApi());
    const { user } = renderApp(`/location/members/${OLA}/history`, [locationSurface]);

    expect(await screen.findByRole("button", { name: "Day after" })).toBeDisabled();
    expect(await screen.findByText("No positions on this day.")).toBeVisible();

    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const dayBefore = screen.getByRole("link", { name: "Day before" });
    expect(dayBefore).toHaveAttribute(
      "href",
      `/location/members/${OLA}/history?day=${localDay(yesterday)}`,
    );
    await user.click(dayBefore);

    expect(await screen.findByRole("heading", { level: 2, name: /^Yesterday, / })).toBeVisible();
    await waitFor(() => {
      expect(calls.some((call) => call.query.get("from") === yesterday.toISOString())).toBe(true);
    });
    const dayAfter = screen.getByRole("link", { name: "Day after" });
    expect(dayAfter).toHaveAttribute("href", `/location/members/${OLA}/history`);
    await user.click(dayAfter);
    expect(await screen.findByRole("heading", { level: 2, name: /^Today, / })).toBeVisible();
  });

  it("goes back no further than the days the family keeps", async () => {
    stubApi(locationApi());
    const now = new Date();
    const oldest = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7));
    renderApp(`/location/members/${OLA}/history?day=${oldest}`, [locationSurface]);

    expect(await screen.findByRole("button", { name: "Day before" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Day after" })).toBeVisible();
  });

  it("shows only today when the family keeps only the newest position", async () => {
    stubApi(locationApi({ admin: false, historyDays: 0 }));
    renderApp(`/location/members/${OLA}/history`, [locationSurface]);

    expect(await screen.findByText("Only the newest position is kept.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Day before" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Day after" })).toBeDisabled();
  });

  it("tells a member who isn't an admin how long history is kept", async () => {
    stubApi(locationApi({ admin: false, historyDays: 14 }));
    const now = new Date();
    const oldest = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14));
    renderApp(`/location/members/${OLA}/history?day=${oldest}`, [locationSurface]);

    expect(await screen.findByText("History is kept 14 days.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Day before" })).toBeDisabled();
  });
});
