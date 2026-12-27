import {
  placeAlertsSchema,
  type LocationMap,
  type LocationMember,
  type LocationSharing,
  type Member,
  type MemberColour,
  type Place,
  type PlaceAlert,
} from "@nothomealone/contracts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatSurface } from "./surfaces/chat/chat-surface.tsx";
import { locationSurface } from "./surfaces/location/location-surface.tsx";
import type { MapCentre, MapViewProps } from "./surfaces/location/map-view.ts";
import {
  problem,
  renderApp,
  signedInAs,
  stubApi,
  type ApiCall,
  type ApiRoutes,
} from "./test-app.tsx";

/** Where the stand-in map says its middle is, as if the member moved it there. */
const CENTRE = { longitude: 21.0123, latitude: 52.2345 };

/** Where the stand-in map says its middle is in a test: CENTRE unless the test says otherwise. */
const shownMap: { centre: MapCentre } = { centre: CENTRE };

// jsdom draws no WebGL: the map stands in as its places' circles and markers, and tells its
// middle once drawn, as MapLibre does.
vi.mock("./surfaces/location/maplibre-map.tsx", () => ({
  MaplibreMap: ({ markers, places, onCentreChange, label }: MapViewProps) => {
    useEffect(() => {
      onCentreChange?.(shownMap.centre);
    }, [onCentreChange]);
    return (
      <div role="region" aria-label={label}>
        {places?.map((place) => (
          <p key={place.id}>
            {`Circle ${place.name ?? "pin"} ${String(place.radiusM)} m${place.emphasised === true ? " emphasised" : ""}`}
          </p>
        ))}
        {markers.map((marker) => (
          <p key={marker.id}>{`Marker ${marker.name}`}</p>
        ))}
      </div>
    );
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  shownMap.centre = CENTRE;
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const TOMEK = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const EWA = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const JAN = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const OLA = "4fad8152-6071-4f90-a132-4d5e6f708192";
const SCHOOL = "50be9263-7182-4a01-b243-5e6f708192a3";
const HOME = "61cfa374-8293-4b12-8354-6f708192a3b4";
const NEW_PLACE = "72d0b485-93a4-4c23-9465-708192a3b4c5";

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

const school: Place = {
  id: SCHOOL,
  name: "School",
  latitude: 52.2,
  longitude: 21.0,
  radiusM: 150,
  icon: "school",
  createdBy: TOMEK,
};
const home: Place = {
  id: HOME,
  name: "Home",
  latitude: 52.25,
  longitude: 21.03,
  radiusM: 100,
  icon: "home",
  createdBy: JAN,
};

/** Anna's alerts: Ola at School both ways, Jan arriving at School, Ola arriving Home. */
const annasAlerts: readonly PlaceAlert[] = [
  { placeId: SCHOOL, memberId: OLA, onArrive: true, onLeave: true },
  { placeId: SCHOOL, memberId: JAN, onArrive: true, onLeave: false },
  { placeId: HOME, memberId: OLA, onArrive: true, onLeave: false },
];

/** Ola at School now; Jan elsewhere; Ewa doesn't share with the caller now. */
const location: readonly LocationMember[] = [
  {
    memberId: OLA,
    isYou: false,
    state: "sharing",
    latest: {
      latitude: 52.2,
      longitude: 21.0,
      accuracyM: 20,
      recordedAt: new Date().toISOString(),
      batteryPercent: 64,
      placeName: { kind: "place", placeId: SCHOOL, name: "School" },
    },
  },
  {
    memberId: JAN,
    isYou: false,
    state: "sharing",
    latest: {
      latitude: 52.18,
      longitude: 21.02,
      accuracyM: 30,
      recordedAt: new Date().toISOString(),
      batteryPercent: 40,
      placeName: null,
    },
  },
  {
    memberId: TOMEK,
    isYou: false,
    state: "paused",
    pausedUntil: new Date(Date.now() + 3_600_000).toISOString(),
  },
  { memberId: EWA, isYou: false, state: "not-sharing" },
];

const readyMap: LocationMap = {
  source: "map-file",
  ready: true,
  attribution: "© OpenStreetMap",
  style: { document: { version: 8, sources: {}, layers: [] } },
  googleMapsInPlayApp: false,
};

type SessionMember = Parameters<typeof signedInAs>[0];

const asOla: SessionMember = {
  id: OLA,
  username: "ola",
  displayName: "Ola",
  role: "child",
  isAdmin: false,
};

function placesApi({
  places = [school, home],
  alerts = annasAlerts,
  me = {},
  permission = "edit",
  routes = {},
}: {
  readonly places?: readonly Place[];
  readonly alerts?: readonly PlaceAlert[];
  readonly me?: SessionMember;
  readonly permission?: "view" | "edit";
  readonly routes?: ApiRoutes;
} = {}): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(me),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/location/members": () => ({ members: location }),
    "GET /api/v1/location/map": () => readyMap,
    "GET /api/v1/location/sharing": (): LocationSharing => ({
      shareWith: [],
      pausedUntil: null,
      stopped: false,
      temporaryShares: [],
      checkInRecipients: [],
      noticeShown: true,
      historyDays: 7,
      membersWithAccess: [ANNA, TOMEK, EWA, JAN, OLA],
    }),
    "PUT /api/v1/location/watching": () => new Response(null, { status: 204 }),
    "GET /api/v1/location/places": () => ({ places }),
    "GET /api/v1/location/place-alerts": () => ({ alerts }),
    "PUT /api/v1/location/place-alerts": (call: ApiCall) => call.body,
    ...routes,
  };
}

/** A route's answer held until the test lets it go. */
function held<T>(answer: T) {
  const { promise, resolve } = Promise.withResolvers<void>();
  return {
    route: async () => {
      await promise;
      return answer;
    },
    release: () => {
      resolve();
    },
  };
}

const sent = (calls: readonly ApiCall[], method: string, path: string) =>
  calls.filter((call) => call.method === method && call.path === path).map((call) => call.body);

describe("the Places tab", () => {
  it("sits between Map and Reminders in Location's tabs", async () => {
    stubApi(placesApi());
    const { user, router } = renderApp("/location", [locationSurface]);

    const tabs = await screen.findByRole("link", { name: "Places" });
    expect(tabs).toHaveAttribute("href", "/location/places");
    const names = within(tabs.closest("nav")!)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(names).toEqual(["Map", "Places", "Reminders", "Sharing"]);

    await user.click(tabs);
    expect(await screen.findByRole("list", { name: "The family's places" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/location/places");
    expect(screen.getByRole("link", { name: "Places" })).toHaveAttribute("aria-current", "page");
  });

  it("lists the places with their radius and how many of the caller's alerts are on", async () => {
    stubApi(placesApi());
    renderApp("/location/places", [locationSurface]);

    const list = await screen.findByRole("list", { name: "The family's places" });
    const rows = within(list).getAllByRole("link");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute("href", `/location/places/${SCHOOL}`);
    expect(await within(rows[0]!).findByText("150 m · 3 alerts on")).toBeVisible();
    expect(within(rows[1]!).getByText("100 m · 1 alert on")).toBeVisible();
    // A screen reader hears the radius and the alerts with the name.
    expect(within(list).getByRole("link", { name: /^School\s*150 m · 3 alerts on$/ })).toBe(
      rows[0],
    );
    expect(within(list).getByRole("link", { name: /^Home\s*100 m · 1 alert on$/ })).toBe(rows[1]);
    expect(screen.getByRole("link", { name: "Add place" })).toHaveAttribute(
      "href",
      "/location/places/new",
    );

    // The map draws each place as a faint circle with its name.
    const map = await screen.findByRole("region", { name: "Family map" });
    expect(within(map).getByText("Circle School 150 m")).toBeInTheDocument();
    expect(within(map).getByText("Circle Home 100 m")).toBeInTheDocument();
  });

  it("says there are no places yet, and offers no Add place to a member with view", async () => {
    stubApi(placesApi({ places: [], alerts: [], permission: "view" }));
    renderApp("/location/places", [locationSurface]);

    expect(await screen.findByText("No places yet")).toBeVisible();
    expect(screen.queryByRole("list", { name: "The family's places" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Add place" })).toBeNull();
  });

  it("shows the family's places on the Map tab too", async () => {
    stubApi(placesApi());
    renderApp("/location", [locationSurface]);

    expect(await screen.findByText("Circle School 150 m")).toBeInTheDocument();
  });
});

describe("adding a place", () => {
  it("posts the name, the pin in the map's middle and the radius, then opens the place", async () => {
    const calls = stubApi(
      placesApi({
        routes: {
          "POST /api/v1/location/places": () =>
            Response.json(
              { ...school, id: NEW_PLACE, name: "Ewa's", radiusM: 200, createdBy: ANNA },
              { status: 201 },
            ),
        },
      }),
    );
    const { user, router } = renderApp("/location/places/new", [locationSurface]);

    expect(await screen.findByRole("heading", { level: 2, name: "New place" })).toBeVisible();
    const save = screen.getByRole("button", { name: "Save place" });
    await waitFor(() => {
      expect(save).toBeEnabled();
    });

    // A name is asked for first.
    await user.click(save);
    expect(await screen.findByText("Give the place a name.")).toBeVisible();
    expect(sent(calls, "POST", "/api/v1/location/places")).toEqual([]);

    await user.type(screen.getByRole("textbox", { name: "Name" }), "Ewa's");
    const radius = screen.getByRole("slider", { name: /^Radius/ });
    expect(radius).toHaveValue("150");
    fireEvent.change(radius, { target: { value: "200" } });
    expect(screen.getByText("· 200 m")).toBeVisible();
    expect(screen.getByText("Circle pin 200 m emphasised")).toBeInTheDocument();

    await user.click(save);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/location/places/${NEW_PLACE}`);
    });
    expect(sent(calls, "POST", "/api/v1/location/places")).toEqual([
      {
        name: "Ewa's",
        latitude: CENTRE.latitude,
        longitude: CENTRE.longitude,
        radiusM: 200,
        icon: "pin",
      },
    ]);
  });

  it("renames a place, sending the name alone", async () => {
    // The map framing the place says its middle is a hair off the pin.
    shownMap.centre = { latitude: school.latitude + 2e-7, longitude: school.longitude };
    const calls = stubApi(
      placesApi({
        routes: {
          [`PATCH /api/v1/location/places/${SCHOOL}`]: () => ({ ...school, name: "Big school" }),
        },
      }),
    );
    const { user, router } = renderApp(`/location/places/${SCHOOL}/edit`, [locationSurface]);

    const name = await screen.findByRole("textbox", { name: "Name" });
    expect(name).toHaveValue("School");
    expect(screen.getByRole("slider", { name: /^Radius/ })).toHaveValue("150");
    await user.clear(name);
    await user.type(name, "Big school");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/location/places/${SCHOOL}`);
    });
    expect(sent(calls, "PATCH", `/api/v1/location/places/${SCHOOL}`)).toEqual([
      { name: "Big school" },
    ]);
  });

  it("sends a moved pin and a new radius, not the name left as it was", async () => {
    const calls = stubApi(
      placesApi({
        routes: {
          [`PATCH /api/v1/location/places/${SCHOOL}`]: () => ({ ...school, radiusM: 200 }),
        },
      }),
    );
    const { user, router } = renderApp(`/location/places/${SCHOOL}/edit`, [locationSurface]);

    fireEvent.change(await screen.findByRole("slider", { name: /^Radius/ }), {
      target: { value: "200" },
    });
    expect(await screen.findByText("Circle pin 200 m emphasised")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/location/places/${SCHOOL}`);
    });
    expect(sent(calls, "PATCH", `/api/v1/location/places/${SCHOOL}`)).toEqual([
      { latitude: CENTRE.latitude, longitude: CENTRE.longitude, radiusM: 200 },
    ]);
  });

  it("sends the icon picked, the place's own one chosen to begin with", async () => {
    const calls = stubApi(
      placesApi({
        routes: {
          [`PATCH /api/v1/location/places/${SCHOOL}`]: () => ({ ...school, icon: "swimming" }),
        },
      }),
    );
    const { user, router } = renderApp(`/location/places/${SCHOOL}/edit`, [locationSurface]);

    expect(await screen.findByRole("radio", { name: "School" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Swimming" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/location/places/${SCHOOL}`);
    });
    expect(sent(calls, "PATCH", `/api/v1/location/places/${SCHOOL}`)).toEqual([
      { latitude: CENTRE.latitude, longitude: CENTRE.longitude, icon: "swimming" },
    ]);
  });

  it("goes back without sending anything when nothing changed", async () => {
    shownMap.centre = { latitude: school.latitude, longitude: school.longitude };
    const calls = stubApi(placesApi());
    const { user, router } = renderApp(`/location/places/${SCHOOL}/edit`, [locationSurface]);

    expect(await screen.findByText("Circle pin 150 m emphasised")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/location/places/${SCHOOL}`);
    });
    expect(sent(calls, "PATCH", `/api/v1/location/places/${SCHOOL}`)).toEqual([]);
  });

  it("renames a place while the map isn't set up", async () => {
    const calls = stubApi(
      placesApi({
        routes: {
          "GET /api/v1/location/map": (): LocationMap => ({
            ...readyMap,
            ready: false,
            style: null,
          }),
          [`PATCH /api/v1/location/places/${SCHOOL}`]: () => ({ ...school, name: "Big school" }),
        },
      }),
    );
    const { user, router } = renderApp(`/location/places/${SCHOOL}/edit`, [locationSurface]);

    expect(await screen.findByRole("heading", { name: "Set up the family's map" })).toBeVisible();
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Big school");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/location/places/${SCHOOL}`);
    });
    expect(sent(calls, "PATCH", `/api/v1/location/places/${SCHOOL}`)).toEqual([
      { name: "Big school" },
    ]);
  });

  it("says the places didn't load, with a retry", async () => {
    stubApi(
      placesApi({
        routes: { "GET /api/v1/location/places": () => problem("/problems/internal-error", 500) },
      }),
    );
    renderApp(`/location/places/${SCHOOL}/edit`, [locationSurface]);

    expect(await screen.findByText("Couldn't load the places.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it.each([
    ["/location/places/new", "New place"],
    [`/location/places/${SCHOOL}/edit`, "Edit place"],
  ])("offers no form at %s to a member with view", async (path, title) => {
    const calls = stubApi(placesApi({ permission: "view" }));
    renderApp(path, [locationSurface]);

    expect(await screen.findByRole("heading", { level: 2, name: title })).toBeVisible();
    expect(screen.getByText("You don't have permission for this.")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to places" })).toHaveAttribute(
      "href",
      "/location/places",
    );
    expect(calls.filter((call) => call.method !== "GET" && call.method !== "PUT")).toEqual([]);
  });
});

const homeUrl = (placeId: string) => `/api/v1/location/places/${placeId}/home`;

/** The server, keeping the one Home as each PUT and DELETE leaves it. */
function homeApi(
  initial: string | null,
  {
    me = {},
    failsOnce = false,
  }: { readonly me?: SessionMember; readonly failsOnce?: boolean } = {},
) {
  let homeId = initial;
  let fails = failsOnce;
  const list = () => [school, home].map((place) => ({ ...place, isHome: place.id === homeId }));
  const set = (placeId: string, next: string | null) => () => {
    if (fails) {
      fails = false;
      return problem("/problems/internal-error", 500);
    }
    homeId = next;
    return list().find((place) => place.id === placeId);
  };
  return stubApi(
    placesApi({
      me,
      routes: {
        "GET /api/v1/location/places": () => ({ places: list() }),
        [`PUT ${homeUrl(SCHOOL)}`]: set(SCHOOL, SCHOOL),
        [`PUT ${homeUrl(HOME)}`]: set(HOME, HOME),
        [`DELETE ${homeUrl(HOME)}`]: set(HOME, null),
      },
    }),
  );
}

describe("which place is Home", () => {
  it("suggests the place with the home icon to a Parent, and marks it", async () => {
    const calls = homeApi(null);
    const { user } = renderApp("/location/places", [locationSurface]);

    expect(await screen.findByText("Which place is Home?")).toBeVisible();
    expect(
      screen.getByText('Connections that may know who is home need it. "Home" looks right.'),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Use it as Home" }));

    // The row's name, then its badge.
    expect(await screen.findByRole("link", { name: /^Home.*Home$/ })).toBeVisible();
    expect(screen.queryByText("Which place is Home?")).toBeNull();
    expect(sent(calls, "PUT", homeUrl(HOME))).toHaveLength(1);
  });

  it("isn't asked of a Child, who has no switch for it either", async () => {
    homeApi(null, { me: asOla });
    const { router } = renderApp("/location/places", [locationSurface]);

    expect(await screen.findByRole("link", { name: /^School/ })).toBeVisible();
    expect(screen.queryByText("Which place is Home?")).toBeNull();
    await router.navigate({ href: `/location/places/${HOME}/edit` });
    expect(await screen.findByRole("textbox", { name: "Name" })).toBeVisible();
    expect(screen.queryByRole("switch", { name: "The family lives here" })).toBeNull();
  });

  it("moves the mark from the place that had it, staying on the form while that fails", async () => {
    shownMap.centre = { latitude: school.latitude, longitude: school.longitude };
    const calls = homeApi(HOME, { failsOnce: true });
    const { user, router } = renderApp(`/location/places/${SCHOOL}/edit`, [locationSurface]);

    const livesHere = await screen.findByRole("switch", { name: "The family lives here" });
    expect(livesHere).not.toBeChecked();
    expect(screen.queryByText('This replaces "Home"')).toBeNull();
    await user.click(livesHere);
    expect(screen.getByText('This replaces "Home"')).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Couldn't save whether the family lives here. Try again."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/location/places/${SCHOOL}`);
    });
    expect(sent(calls, "PUT", homeUrl(SCHOOL))).toHaveLength(2);
    expect(sent(calls, "PATCH", `/api/v1/location/places/${SCHOOL}`)).toEqual([]);
    await user.click(await screen.findByRole("link", { name: "Back to places" }));
    expect(await screen.findByRole("link", { name: /^School.*Home$/ })).toBeVisible();
    expect(screen.getByRole("link", { name: /^Home.*on$/ })).toBeVisible();
  });
});

describe("a place and the caller's alerts", () => {
  it("shows the place on the map, who added it and who is there now", async () => {
    stubApi(placesApi());
    renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    expect(await screen.findByRole("heading", { level: 2, name: "School" })).toBeVisible();
    expect(await screen.findByText("150 m · Added by Tomek · Ola is here now")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to places" })).toHaveAttribute(
      "href",
      "/location/places",
    );
    expect(screen.getByRole("link", { name: "Edit place" })).toHaveAttribute(
      "href",
      `/location/places/${SCHOOL}/edit`,
    );
    const map = await screen.findByRole("region", { name: "Family map" });
    expect(within(map).getByText("Circle School 150 m emphasised")).toBeInTheDocument();
    expect(within(map).getByText("Circle Home 100 m")).toBeInTheDocument();
  });

  it("puts the caller's whole list with one switch changed", async () => {
    const calls = stubApi(placesApi());
    const { user } = renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    const table = await screen.findByRole("table");
    // One row per other member with Location access.
    expect(
      within(table)
        .getAllByRole("rowheader")
        .map((cell) => within(cell).getByText(/^(Tomek|Ewa|Jan|Ola)$/).textContent),
    ).toEqual(["Tomek", "Ewa", "Jan", "Ola"]);
    // The switches wait for the caller's alerts.
    expect(
      await screen.findByRole("switch", {
        name: "Tell me when Ola arrives at School",
        checked: true,
      }),
    ).toBeEnabled();
    expect(screen.getByRole("switch", { name: "Tell me when Ola leaves School" })).toBeChecked();
    const janLeaves = await screen.findByRole("switch", { name: "Tell me when Jan leaves School" });
    expect(janLeaves).not.toBeChecked();

    await user.click(janLeaves);
    expect(janLeaves).toBeChecked();
    await waitFor(() => {
      expect(sent(calls, "PUT", "/api/v1/location/place-alerts")).toHaveLength(1);
    });
    const body = placeAlertsSchema.parse(sent(calls, "PUT", "/api/v1/location/place-alerts")[0]);
    expect(body.alerts).toHaveLength(3);
    expect(body.alerts).toEqual(
      expect.arrayContaining([
        annasAlerts[0],
        annasAlerts[2],
        { placeId: SCHOOL, memberId: JAN, onArrive: true, onLeave: true },
      ]),
    );

    // Both off drops the place and person from the list.
    await user.click(screen.getByRole("switch", { name: "Tell me when Ola arrives at School" }));
    await user.click(screen.getByRole("switch", { name: "Tell me when Ola leaves School" }));
    await waitFor(() => {
      expect(sent(calls, "PUT", "/api/v1/location/place-alerts")).toHaveLength(3);
    });
    const last = placeAlertsSchema.parse(
      sent(calls, "PUT", "/api/v1/location/place-alerts").at(-1),
    );
    expect(last.alerts.some((alert) => alert.placeId === SCHOOL && alert.memberId === OLA)).toBe(
      false,
    );
  });

  it("greys a member who doesn't share with the caller now, whose switches still work", async () => {
    const calls = stubApi(placesApi());
    const { user } = renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    const ewa = (await screen.findByText("Ewa")).closest("tr")!;
    expect(within(ewa).getByText("Not sharing with you now")).toBeVisible();
    const tomek = screen.getByText("Tomek").closest("tr")!;
    // Paused is not sharing now either.
    expect(within(tomek).getByText("Not sharing with you now")).toBeVisible();
    const jan = screen.getByText("Jan").closest("tr")!;
    expect(within(jan).queryByText("Not sharing with you now")).toBeNull();

    const ewaArrives = within(ewa).getByRole("switch", {
      name: "Tell me when Ewa arrives at School",
    });
    await waitFor(() => {
      expect(ewaArrives).toBeEnabled();
    });
    await user.click(ewaArrives);
    await waitFor(() => {
      expect(sent(calls, "PUT", "/api/v1/location/place-alerts")).toHaveLength(1);
    });
  });

  it("puts a switch back and says so when saving fails", async () => {
    let reads = 0;
    const calls = stubApi(
      placesApi({
        routes: {
          // Only the first read answers: the switch can't come back from reading the alerts again.
          "GET /api/v1/location/place-alerts": () =>
            (reads += 1) === 1 ? { alerts: annasAlerts } : problem("/problems/internal-error", 500),
          "PUT /api/v1/location/place-alerts": () => problem("/problems/internal-error", 500),
        },
      }),
    );
    const { user } = renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    const janLeaves = await screen.findByRole("switch", { name: "Tell me when Jan leaves School" });
    await waitFor(() => {
      expect(janLeaves).toBeEnabled();
    });
    await user.click(janLeaves);
    expect(await screen.findByText("Couldn't save your alerts.")).toBeVisible();
    await waitFor(() => {
      expect(sent(calls, "GET", "/api/v1/location/place-alerts")).toHaveLength(2);
    });
    expect(janLeaves).not.toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Tell me when Jan arrives at School" }),
    ).toBeChecked();
  });

  it("sends a quick second switch after the first, keeping both", async () => {
    const first = held<unknown>(undefined);
    let puts = 0;
    const calls = stubApi(
      placesApi({
        routes: {
          "PUT /api/v1/location/place-alerts": async (call: ApiCall) => {
            if ((puts += 1) === 1) await first.route();
            return call.body;
          },
        },
      }),
    );
    const { user } = renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    const janLeaves = await screen.findByRole("switch", { name: "Tell me when Jan leaves School" });
    await waitFor(() => {
      expect(janLeaves).toBeEnabled();
    });
    await user.click(janLeaves);
    await user.click(screen.getByRole("switch", { name: "Tell me when Ewa arrives at School" }));
    first.release();

    await waitFor(() => {
      expect(sent(calls, "PUT", "/api/v1/location/place-alerts")).toHaveLength(2);
    });
    const last = placeAlertsSchema.parse(sent(calls, "PUT", "/api/v1/location/place-alerts")[1]);
    expect(last.alerts).toEqual(
      expect.arrayContaining([
        { placeId: SCHOOL, memberId: JAN, onArrive: true, onLeave: true },
        { placeId: SCHOOL, memberId: EWA, onArrive: true, onLeave: false },
      ]),
    );
    expect(janLeaves).toBeChecked();
  });

  it("leaves out the alerts of a place that is gone", async () => {
    const gone = { placeId: NEW_PLACE, memberId: OLA, onArrive: true, onLeave: false };
    const calls = stubApi(placesApi({ alerts: [...annasAlerts, gone] }));
    const { user } = renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    const janLeaves = await screen.findByRole("switch", { name: "Tell me when Jan leaves School" });
    await waitFor(() => {
      expect(janLeaves).toBeEnabled();
    });
    await user.click(janLeaves);
    await waitFor(() => {
      expect(sent(calls, "PUT", "/api/v1/location/place-alerts")).toHaveLength(1);
    });
    const body = placeAlertsSchema.parse(sent(calls, "PUT", "/api/v1/location/place-alerts")[0]);
    expect(body.alerts).toHaveLength(3);
    expect(body.alerts).not.toContainEqual(gone);
  });

  it("says the caller's alerts didn't load, with a retry", async () => {
    let reads = 0;
    stubApi(
      placesApi({
        routes: {
          "GET /api/v1/location/place-alerts": () =>
            (reads += 1) === 1 ? problem("/problems/internal-error", 500) : { alerts: annasAlerts },
        },
      }),
    );
    const { user } = renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    expect(await screen.findByText("Couldn't load your alerts.")).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("switch", { name: "Tell me when Ola arrives at School" }),
    ).toBeChecked();
  });

  it("waits for who shares now, and says so when it doesn't load", async () => {
    const sharingNow = held<unknown>(problem("/problems/internal-error", 500));
    stubApi(placesApi({ routes: { "GET /api/v1/location/members": sharingNow.route } }));
    renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    expect(await screen.findByRole("heading", { level: 2, name: "School" })).toBeVisible();
    // Nobody is said to be not sharing before it is known.
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Not sharing with you now")).toBeNull();
    sharingNow.release();
    expect(await screen.findByText("Couldn't load your alerts.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("says the place is gone when it isn't the family's any more", async () => {
    stubApi(placesApi({ places: [home] }));
    renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    expect(await screen.findByRole("heading", { name: "This place is gone" })).toBeVisible();
  });
});

/** The places with Location's edit, and Chat on, or off, with the permission given. */
function withChat(chat: "none" | "view" | "edit", chatOn = true): ApiRoutes {
  return placesApi({
    routes: {
      "GET /api/v1/modules": () => ({
        modules: [
          { key: "location", on: true, requires: [], permission: "edit" },
          { key: "chat", on: chatOn, requires: [], permission: chat },
        ],
      }),
      "GET /api/v1/chat/conversations": () => ({ conversations: [] }),
    },
  });
}

describe("Send to chat on a place", () => {
  it("is offered at the pane's foot while Chat is on with edit, beside Delete, and opens its dialog", async () => {
    stubApi(withChat("edit"));
    const { user } = renderApp(`/location/places/${SCHOOL}`, [locationSurface, chatSurface]);

    const send = await screen.findByRole("button", { name: "Send to chat" });
    expect(screen.getByRole("button", { name: "Delete place" })).toBeVisible();
    await user.click(send);
    expect(await screen.findByRole("dialog", { name: "Send to chat" })).toBeVisible();
  });

  it.each([
    { state: "Chat's permission view", chat: "view" as const, on: true },
    { state: "Chat's permission none", chat: "none" as const, on: true },
    { state: "Chat switched off", chat: "edit" as const, on: false },
  ])("isn't offered with $state", async ({ chat, on }) => {
    stubApi(withChat(chat, on));
    renderApp(`/location/places/${SCHOOL}`, [locationSurface, chatSurface]);

    expect(await screen.findByRole("button", { name: "Delete place" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Send to chat" })).toBeNull();
  });
});

describe("deleting a place", () => {
  it("asks first, deletes it and goes back to the places", async () => {
    const calls = stubApi(
      placesApi({
        routes: {
          [`DELETE /api/v1/location/places/${SCHOOL}`]: () => new Response(null, { status: 204 }),
        },
      }),
    );
    const { user, router } = renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    await user.click(await screen.findByRole("button", { name: "Delete place" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete School?" });
    expect(
      within(dialog).getByText(
        "School goes from the map for the whole family, with everyone's arrive and leave alerts for it.",
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Delete place" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/location/places");
    });
    expect(sent(calls, "DELETE", `/api/v1/location/places/${SCHOOL}`)).toHaveLength(1);
    expect(await screen.findByText("School deleted")).toBeVisible();
  });

  it("goes back to the places even when the list read again is slow", async () => {
    const after = held({ places: [home] });
    let deleted = false;
    stubApi(
      placesApi({
        routes: {
          "GET /api/v1/location/places": () =>
            deleted ? after.route() : { places: [school, home] },
          [`DELETE /api/v1/location/places/${SCHOOL}`]: () => {
            deleted = true;
            return new Response(null, { status: 204 });
          },
        },
      }),
    );
    const { user, router } = renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    await user.click(await screen.findByRole("button", { name: "Delete place" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete School?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete place" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/location/places");
    });
    expect(await screen.findByText("School deleted")).toBeVisible();
    const list = await screen.findByRole("list", { name: "The family's places" });
    expect(within(list).queryByText("School")).toBeNull();
    after.release();
  });

  it("is offered to the place's creator, a Parent or an admin only", async () => {
    stubApi(placesApi({ me: asOla }));
    renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    // A Child who didn't add it: alerts, but no Delete.
    expect(await screen.findByRole("table")).toBeVisible();
    expect(screen.getByRole("link", { name: "Edit place" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Delete place" })).toBeNull();
  });

  it("is offered to a Child who added the place", async () => {
    stubApi(placesApi({ me: { ...asOla, id: JAN, username: "jan", displayName: "Jan" } }));
    renderApp(`/location/places/${HOME}`, [locationSurface]);

    expect(await screen.findByRole("button", { name: "Delete place" })).toBeVisible();
  });

  it("is offered to a Parent who didn't add it", async () => {
    stubApi(placesApi({ me: { id: EWA, username: "ewa", displayName: "Ewa", isAdmin: false } }));
    renderApp(`/location/places/${SCHOOL}`, [locationSurface]);

    expect(await screen.findByRole("button", { name: "Delete place" })).toBeVisible();
  });
});
