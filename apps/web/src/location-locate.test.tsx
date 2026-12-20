import type { LocationMember, Member } from "@nothomealone/contracts";
import { problemTypes } from "@nothomealone/contracts";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { locationSurface } from "./surfaces/location/location-surface.tsx";
import type { MapViewProps } from "./surfaces/location/map-view.ts";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

// jsdom draws no WebGL: the map stands in as its markers, with whether each pulses.
vi.mock("./surfaces/location/maplibre-map.tsx", () => ({
  MaplibreMap: ({ markers, label }: MapViewProps) => (
    <div role="region" aria-label={label}>
      {markers.map((marker) => (
        <span
          key={marker.id}
        >{`Marker ${marker.name}${marker.locating === true ? " pulsing" : ""}`}</span>
      ))}
    </div>
  ),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const OLA = "4fad8152-6071-4f90-a132-4d5e6f708192";
const NOW = new Date();

const members: readonly Member[] = [
  {
    id: ANNA,
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    state: "active",
    colour: "teal",
    customColour: null,
    avatarUrl: null,
    birthday: null,
  },
  {
    id: OLA,
    username: "ola",
    displayName: "Ola",
    role: "child",
    isAdmin: false,
    state: "active",
    colour: "pink",
    customColour: null,
    avatarUrl: null,
    birthday: null,
  },
];

const location: readonly LocationMember[] = [
  {
    memberId: OLA,
    isYou: false,
    state: "sharing",
    latest: {
      latitude: 52.2,
      longitude: 21.0,
      accuracyM: 20,
      recordedAt: new Date(NOW.getTime() - 13 * 60_000).toISOString(),
      batteryPercent: 64,
      placeName: null,
    },
  },
];

const locateUrl = `/api/v1/location/members/${OLA}/locate`;

function api(locate: () => Response) {
  return stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: true, requires: [], permission: "edit" }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/location/members": () => ({ members: location }),
    "GET /api/v1/location/map": () => ({
      source: "map-file",
      ready: true,
      attribution: "",
      style: { document: { version: 8, sources: {}, layers: [] } },
      googleMapsInPlayApp: false,
    }),
    "GET /api/v1/location/sharing": () => ({
      shareWith: [],
      pausedUntil: null,
      stopped: false,
      temporaryShares: [],
      checkInRecipients: [],
      noticeShown: true,
      historyDays: 7,
      membersWithAccess: [],
    }),
    "PUT /api/v1/location/watching": () => new Response(null, { status: 204 }),
    [`POST ${locateUrl}`]: locate,
  });
}

describe("Location › Locate now", () => {
  it("shows locating with a pulsing marker and a chip, then no answer after 60 seconds", async () => {
    api(() => new Response(null, { status: 202 }));
    renderApp(`/location?member=${OLA}`, [locationSurface]);

    const button = await screen.findByRole("button", { name: "Locate now" });
    // The page is up: from here the timers are the test's, as the wait for an answer is a timer.
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    fireEvent.click(button);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByRole("button", { name: "Locating…" })).toBeDisabled();
    expect(screen.getByText("Asking Ola's phone for a fresh position.")).toBeVisible();
    expect(screen.getByText("Locating Ola…")).toBeVisible();
    expect(screen.getByText("Marker Ola pulsing")).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    const alert = screen.getByText("No answer yet").closest("[role]");
    expect(alert).toHaveTextContent("Ola's phone hasn't answered. Last seen 13 min ago");
    expect(alert).toHaveTextContent(
      "The phone may be off, without a connection, or not sharing in the background.",
    );
    expect(screen.getByRole("button", { name: "Locate again" })).toBeEnabled();
    expect(screen.queryByText("Locating Ola…")).toBeNull();
  });

  it("says in the card when the phone can't be asked", async () => {
    api(() => problem(problemTypes.noPhoneToReach, 409));
    const { user } = renderApp(`/location?member=${OLA}`, [locationSurface]);

    await user.click(await screen.findByRole("button", { name: "Locate now" }));

    expect(
      await screen.findByText(
        "Ola's phone can't be asked now. The position updates when it next sends.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Locate now" })).toBeEnabled();
    expect(
      within(screen.getByRole("region", { name: "Sharing with you" })).queryByText("Locating…"),
    ).toBeNull();
  });

  it("says to try again in a minute when asked too soon", async () => {
    api(() => problem(problemTypes.rateLimited, 429));
    const { user } = renderApp(`/location?member=${OLA}`, [locationSurface]);

    await user.click(await screen.findByRole("button", { name: "Locate now" }));

    expect(await screen.findByText("You asked a moment ago. Try again in a minute.")).toBeVisible();
  });
});
