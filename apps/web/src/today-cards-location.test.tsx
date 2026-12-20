import type { LocationMember, Member } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { locationSurface } from "./surfaces/location/location-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const OLA = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const TOMEK = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const JAN = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const EWA = "4fad8152-6071-4f90-a132-4d5e6f708192";

const member = (id: string, displayName: string, colour: Member["colour"]): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role: "parent",
  isAdmin: false,
  state: "active",
  colour,
  customColour: null,
  avatarUrl: null,
  birthday: null,
});

const family: readonly Member[] = [
  member(ANNA, "Anna", "teal"),
  member(OLA, "Ola", "pink"),
  member(TOMEK, "Tomek", "blue"),
  member(JAN, "Jan", "green"),
  member(EWA, "Ewa", "orange"),
];

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function server(members: () => readonly LocationMember[] | Response): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: true, requires: [], permission: "edit" }],
    }),
    "GET /api/v1/members": () => ({ members: family }),
    "GET /api/v1/location/members": () => {
      const answer = members();
      return answer instanceof Response ? answer : { members: answer };
    },
  };
}

function render() {
  return renderApp("/", [locationSurface]);
}

describe("Location's Today card", () => {
  it("lists who shares with the viewer, paused members too, each opening the map at them", async () => {
    const pausedUntil = new Date(Date.now() + 3 * 60 * 60_000);
    // Read before rendering, as the card's clock is, so "3 min ago" doesn't slip to 2.
    const tomekAt = minutesAgo(5);
    const olaAt = minutesAgo(3);
    stubApi(
      server(() => [
        // The viewer, newest of all, isn't one of the card's rows.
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
        { memberId: EWA, isYou: false, state: "not-sharing" },
        { memberId: JAN, isYou: false, state: "paused", pausedUntil: pausedUntil.toISOString() },
        {
          memberId: TOMEK,
          isYou: false,
          state: "sharing",
          latest: {
            latitude: 52.23,
            longitude: 21.01,
            accuracyM: 20,
            recordedAt: tomekAt,
            batteryPercent: 91,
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
            accuracyM: 15,
            recordedAt: olaAt,
            batteryPercent: 9,
            placeName: {
              kind: "place",
              placeId: "5abe9263-7182-4a01-b243-5e6f708192a3",
              name: "School",
            },
          },
        },
      ]),
    );
    render();

    const list = await screen.findByRole("list", { name: "Who is where" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);

    // The newest position first, then the paused; Ewa doesn't share with the viewer.
    const ola = within(rows[0]!);
    expect(ola.getByRole("link")).toHaveAttribute("href", `/location?member=${OLA}`);
    expect(ola.getByText("Ola")).toBeVisible();
    expect(ola.getByText("At School")).toBeVisible();
    expect(ola.getByText("3 min ago")).toBeVisible();
    expect(ola.getByText("9%")).toBeVisible();

    const tomek = within(rows[1]!);
    expect(tomek.getByText("near Marszałkowska")).toBeVisible();
    expect(tomek.getByText("5 min ago")).toBeVisible();
    expect(tomek.getByText("91%")).toBeVisible();

    const jan = within(rows[2]!);
    expect(jan.getByRole("link")).toHaveAttribute("href", `/location?member=${JAN}`);
    // The time alone today; in the evening, 3 hours on is tomorrow, said with its day.
    const today = pausedUntil.toDateString() === new Date().toDateString();
    const time = new Intl.DateTimeFormat(
      "en",
      today
        ? { timeStyle: "short" }
        : { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" },
    ).format(pausedUntil);
    expect(jan.getByText(`Paused until ${time}`)).toBeVisible();
    expect(jan.queryByText(/ago/)).toBeNull();
    expect(screen.queryByText("Ewa")).toBeNull();
  });

  it("says when a phone stopped sending, without the time twice", async () => {
    const recordedAt = minutesAgo(3 * 60);
    stubApi(
      server(() => [
        {
          memberId: TOMEK,
          isYou: false,
          state: "sharing",
          latest: {
            latitude: 52.23,
            longitude: 21.01,
            accuracyM: 20,
            recordedAt,
            batteryPercent: null,
            placeName: null,
          },
        },
      ]),
    );
    render();

    const list = await screen.findByRole("list", { name: "Who is where" });
    expect(within(list).getByText("Last seen 3 h ago")).toBeVisible();
    expect(within(list).getAllByText(/3 h ago/)).toHaveLength(1);
  });

  it("invites the viewer to share when nobody shares with them", async () => {
    stubApi(server(() => [{ memberId: EWA, isYou: false, state: "not-sharing" }]));
    render();

    expect(await screen.findByText("Nobody shares their location with you yet")).toBeVisible();
    expect(
      screen.getByText("Share yours, and ask your family to share theirs in the app."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Share my location" })).toHaveAttribute(
      "href",
      "/location/sharing",
    );
    expect(screen.queryByRole("list", { name: "Who is where" })).toBeNull();
  });

  it("says when the card can't be loaded", async () => {
    stubApi(server(() => problem("/problems/internal", 500)));
    render();

    expect(await screen.findByText("Who is where couldn't be loaded.")).toBeVisible();
  });
});
