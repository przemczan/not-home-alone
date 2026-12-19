import {
  GIB,
  MIB,
  problemTypes,
  type LocationSettings,
  type MapSize,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { locationSurface } from "./surfaces/location/location-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const url = "/api/v1/location/settings";
const sizeUrl = "/api/v1/location/map/size";
const downloadUrl = "/api/v1/location/map/download";

const poland = {
  region: { kind: "country", code: "PL", detail: "zoom-12" },
  world: false,
} as const;

const defaults: LocationSettings = {
  historyDays: 7,
  mapFile: {
    area: poland,
    buildDate: "2026-12-01",
    sourceUrl: "https://build.protomaps.com/20261201.pmtiles",
    bytes: 512 * MIB,
    downloadedAt: "2026-12-02T09:30:00.000Z",
  },
  hostedMap: { provider: null, apiKey: null, googleMapsInPlayApp: false },
  download: null,
};

const measured: MapSize = {
  bytes: 120 * MIB,
  freeBytes: 40 * GIB,
  reserveBytes: 2 * GIB,
  buildDate: "2026-12-15",
};

function server(routes: ApiRoutes = {}, settings: () => LocationSettings = () => defaults) {
  return stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: true, requires: [], permission: "edit" }],
    }),
    [`GET ${url}`]: () => settings(),
    ...routes,
  });
}

function render() {
  return renderApp("/location/settings", [locationSurface]);
}

describe("the Location settings", () => {
  it("shows the history kept, the map file and the map's source", async () => {
    server();
    render();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Location settings" }),
    ).toBeVisible();
    expect(await screen.findByLabelText("Keep history for")).toHaveValue("7");
    const mapFile = screen.getByRole("region", { name: "Map file" });
    expect(within(mapFile).getByText("Poland at zoom 12")).toBeVisible();
    expect(within(mapFile).getByText("512 MB")).toBeVisible();
    expect(within(mapFile).getByText("December 1, 2026")).toBeVisible();
    expect(screen.getByRole("radio", { name: /The family's map file/ })).toBeChecked();
    expect(screen.queryByText("The provider sees where members look")).toBeNull();
    // The picker starts at the map file's area, so a refresh is Measure then Download.
    expect(screen.getByRole("radio", { name: /A country/ })).toBeChecked();
    expect(screen.getByLabelText("Country code")).toHaveValue("PL");
  });

  it("is not available to a member who isn't an admin", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      "GET /api/v1/modules": () => ({
        modules: [{ key: "location", on: true, requires: [], permission: "edit" }],
      }),
      [`GET ${url}`]: () => defaults,
    });
    render();

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeVisible();
    expect(calls.some((call) => call.path === url)).toBe(false);
  });

  it("says when the settings can't be loaded", async () => {
    server({ [`GET ${url}`]: () => problem("/problems/internal", 500) });
    render();

    expect(await screen.findByText("Couldn't load the Location settings.")).toBeVisible();
  });

  it("saves the history kept with the hosted map as it is", async () => {
    const calls = server({ [`PUT ${url}`]: () => ({ ...defaults, historyDays: 30 }) });
    const { user } = render();

    await user.selectOptions(await screen.findByLabelText("Keep history for"), "30 days");
    await user.click(
      within(screen.getByRole("region", { name: "History" })).getByRole("button", {
        name: "Save changes",
      }),
    );

    expect(await screen.findByText("History setting saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      historyDays: 30,
      hostedMap: defaults.hostedMap,
    });
  });

  it("shows the server's refusal of a change", async () => {
    server({ [`PUT ${url}`]: () => problem(problemTypes.forbidden, 403) });
    const { user } = render();

    await user.selectOptions(await screen.findByLabelText("Keep history for"), "0");
    await user.click(
      within(screen.getByRole("region", { name: "History" })).getByRole("button", {
        name: "Save changes",
      }),
    );

    expect(
      await screen.findByText("Only an admin can change the Location settings."),
    ).toBeVisible();
  });

  it("measures an area, shows its size and the free space, then downloads it", async () => {
    let settings: LocationSettings = defaults;
    const calls = server(
      {
        [`POST ${sizeUrl}`]: () => measured,
        [`POST ${downloadUrl}`]: () => {
          settings = {
            ...defaults,
            download: {
              state: "running",
              area: { region: { kind: "country", code: "CZ", detail: "full" }, world: true },
              bytesDone: 30 * MIB,
              bytesTotal: 120 * MIB,
              startedAt: "2026-12-19T10:00:00.000Z",
            },
          };
          return new Response(null, { status: 202 });
        },
      },
      () => settings,
    );
    const { user } = render();

    const code = await screen.findByLabelText("Country code");
    await user.clear(code);
    await user.type(code, "cz");
    expect(screen.getByText("Czechia")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Detail"), "Full detail");
    await user.click(screen.getByRole("checkbox", { name: /Add the world for context/ }));
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Measure" }));

    const download = within(screen.getByRole("region", { name: "Download a map" }));
    expect(await download.findByText("120 MB")).toBeVisible();
    expect(download.getByText("40 GB")).toBeVisible();
    expect(download.getByText("2 GB")).toBeVisible();
    expect(download.getByText("December 15, 2026")).toBeVisible();
    const area = { region: { kind: "country", code: "CZ", detail: "full" }, world: true };
    expect(calls.find((call) => call.path === sizeUrl)?.body).toEqual({ area });

    await user.click(download.getByRole("button", { name: "Download" }));

    expect(calls.find((call) => call.path === downloadUrl)?.body).toEqual({ area });
    const progress = await screen.findByRole("progressbar", { name: "Map download" });
    expect(progress).toHaveAttribute("aria-valuenow", String(30 * MIB));
    expect(
      screen.getByText(
        "Downloading a new map file: Czechia at full detail, with the world for context",
      ),
    ).toBeVisible();
  });

  it("forgets the measure once the area changes", async () => {
    server({ [`POST ${sizeUrl}`]: () => measured });
    const { user } = render();

    await user.click(await screen.findByRole("button", { name: "Measure" }));
    expect(await screen.findByRole("button", { name: "Download" })).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: /Add the world for context/ }));

    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.queryByText("120 MB")).toBeNull();
  });

  it("warns when the download would eat into the upload reserve, and won't start it", async () => {
    server({ [`POST ${sizeUrl}`]: () => ({ ...measured, freeBytes: 2 * GIB }) });
    const { user } = render();

    await user.click(await screen.findByRole("button", { name: "Measure" }));

    expect(
      await screen.findByText(
        "There isn't enough free space: this download would leave less than the space kept free for uploads.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
  });

  it("says when the map source can't be reached", async () => {
    server({
      [`POST ${sizeUrl}`]: () => problem(problemTypes.mapSourceUnavailable, 502),
    });
    const { user } = render();

    await user.click(await screen.findByRole("button", { name: "Measure" }));

    expect(
      await screen.findByText(
        "The map source can't be reached, or has no map for this version of the app. Try again later.",
      ),
    ).toBeVisible();
  });

  it("refuses a box that isn't one, sending nothing", async () => {
    const calls = server();
    const { user } = render();

    await user.click(await screen.findByRole("radio", { name: /A city or area/ }));
    await user.type(screen.getByLabelText("West edge"), "200");
    await user.type(screen.getByLabelText("South edge"), "52,4");
    await user.type(screen.getByLabelText("East edge"), "abc");
    await user.type(screen.getByLabelText("North edge"), "52.1");
    await user.click(screen.getByRole("button", { name: "Measure" }));

    expect(screen.getByLabelText("West edge")).toHaveAccessibleDescription(
      "Enter a number from -180 to 180.",
    );
    expect(screen.getByLabelText("East edge")).toHaveAccessibleDescription(
      "Enter a number of degrees, such as 21.01.",
    );
    expect(screen.getByLabelText("North edge")).toHaveAccessibleDescription(
      "The north edge must be above the south edge.",
    );
    expect(calls.some((call) => call.path === sizeUrl)).toBe(false);
  });

  it("measures a box typed with decimal commas", async () => {
    const calls = server({ [`POST ${sizeUrl}`]: () => measured });
    const { user } = render();

    await user.click(await screen.findByRole("radio", { name: /A city or area/ }));
    await user.type(screen.getByLabelText("West edge"), "20,85");
    await user.type(screen.getByLabelText("South edge"), "52.1");
    await user.type(screen.getByLabelText("East edge"), "21.27");
    await user.type(screen.getByLabelText("North edge"), "52.37");
    await user.click(screen.getByRole("button", { name: "Measure" }));

    await waitFor(() => {
      expect(calls.find((call) => call.path === sizeUrl)?.body).toEqual({
        area: {
          region: {
            kind: "box",
            west: 20.85,
            south: 52.1,
            east: 21.27,
            north: 52.37,
            detail: "full",
          },
          world: false,
        },
      });
    });
  });

  it("asks for the world or an area when neither is picked", async () => {
    const calls = server();
    const { user } = render();

    await user.click(await screen.findByRole("radio", { name: /No area in detail/ }));
    await user.click(screen.getByRole("button", { name: "Measure" }));

    expect(screen.getByText("Pick an area in detail, the world, or both.")).toBeVisible();
    expect(calls.some((call) => call.path === sizeUrl)).toBe(false);
  });

  it("shows why the last download stopped", async () => {
    server({}, () => ({
      ...defaults,
      download: {
        state: "failed",
        area: poland,
        reason: "not-enough-space",
        failedAt: "2026-12-18T08:00:00.000Z",
      },
    }));
    render();

    expect(await screen.findByText("The map download stopped")).toBeVisible();
    expect(screen.getByText(/There wasn't enough free space left\./)).toBeVisible();
  });

  it("says there is no map file yet", async () => {
    server({}, () => ({ ...defaults, mapFile: null }));
    render();

    expect(
      await screen.findByText("No map file yet. Pick an area below, measure it and download it."),
    ).toBeVisible();
  });

  it("switches to a hosted map with the family's key, showing the warning", async () => {
    const hostedMap = {
      provider: "maptiler",
      apiKey: "abc123",
      googleMapsInPlayApp: true,
    } as const;
    const calls = server({ [`PUT ${url}`]: () => ({ ...defaults, hostedMap }) });
    const { user } = render();

    await user.click(await screen.findByRole("radio", { name: /MapTiler/ }));
    expect(screen.getByText("The provider sees where members look")).toBeVisible();
    const hosted = within(screen.getByRole("region", { name: "Hosted map" }));
    await user.click(hosted.getByRole("button", { name: "Save changes" }));

    expect(screen.getByLabelText("API key")).toHaveAccessibleDescription(
      "Enter the key from the family's MapTiler account.",
    );
    expect(calls.some((call) => call.method === "PUT")).toBe(false);

    await user.type(screen.getByLabelText("API key"), " abc123 ");
    await user.click(screen.getByRole("switch", { name: /Google Maps in the Google Play app/ }));
    await user.click(hosted.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Map source saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      historyDays: 7,
      hostedMap,
    });
  });

  it("sends no key for OpenFreeMap", async () => {
    const hostedMap = {
      provider: "openfreemap",
      apiKey: null,
      googleMapsInPlayApp: false,
    } as const;
    const calls = server({ [`PUT ${url}`]: () => ({ ...defaults, hostedMap }) });
    const { user } = render();

    await user.click(await screen.findByRole("radio", { name: /OpenFreeMap/ }));
    expect(screen.queryByLabelText("API key")).toBeNull();
    await user.click(
      within(screen.getByRole("region", { name: "Hosted map" })).getByRole("button", {
        name: "Save changes",
      }),
    );

    await waitFor(() => {
      expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
        historyDays: 7,
        hostedMap,
      });
    });
  });

  it("keeps both changes when History and Hosted map are saved one right after the other", async () => {
    const firstSave = Promise.withResolvers<void>();
    const calls = server({
      [`PUT ${url}`]: async ({ body }) => {
        if (calls.filter((call) => call.method === "PUT").length === 1) await firstSave.promise;
        if (typeof body !== "object" || body === null) throw new Error("A change has a body.");
        return { ...defaults, ...body };
      },
    });
    const { user } = render();

    await user.selectOptions(await screen.findByLabelText("Keep history for"), "30 days");
    await user.click(
      within(screen.getByRole("region", { name: "History" })).getByRole("button", {
        name: "Save changes",
      }),
    );
    await user.click(screen.getByRole("radio", { name: /OpenFreeMap/ }));
    await user.click(
      within(screen.getByRole("region", { name: "Hosted map" })).getByRole("button", {
        name: "Save changes",
      }),
    );
    // The map source waits for the history to be saved, so it doesn't send the old history back.
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(1);
    firstSave.resolve();

    expect(await screen.findByText("Map source saved.")).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
      { historyDays: 30, hostedMap: defaults.hostedMap },
      {
        historyDays: 30,
        hostedMap: { provider: "openfreemap", apiKey: null, googleMapsInPlayApp: false },
      },
    ]);
  });
});
