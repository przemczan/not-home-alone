import { locationSettingsSchema } from "@nothomealone/contracts";
import { expect, test } from "./support/test.ts";
import { watchCspViolations } from "./support/csp.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders } from "./support/instance.ts";

/** OpenFreeMap's style as the test serves it: a background alone, so no tile leaves the machine. */
const backgroundStyle = {
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#dde4d8" } }],
};

/*
 * The family map in a real browser, with MapLibre's own stylesheet and the server's CSP: the map's
 * container has a size, so the map draws (docs/location/design/location-fixes.html#s-web-ok).
 */
test("the family map draws with a hosted map, under the CSP", async ({ browser }) => {
  // The admin is every test's, and the others read its screens in Polish, so it stays in Polish:
  // switching it to English would change their screens while they run.
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const settings = await admin.request.get("/api/v1/location/settings");
  expect(settings.status(), "reading the location settings").toBe(200);
  const { historyDays } = locationSettingsSchema.parse(await settings.json());
  const changed = await admin.request.put("/api/v1/location/settings", {
    headers: apiHeaders,
    data: {
      historyDays,
      hostedMap: { provider: "openfreemap", apiKey: null, googleMapsInPlayApp: false },
    },
  });
  expect(changed.status(), "choosing OpenFreeMap").toBe(200);
  await admin.route("https://tiles.openfreemap.org/**", (route) =>
    route.fulfill({ json: backgroundStyle }),
  );
  const cspViolations = await watchCspViolations(admin);

  await admin.goto("/location");

  const map = admin.getByRole("region", { name: "Mapa rodziny" });
  await expect(map.locator("canvas.maplibregl-canvas")).toBeVisible();
  // MapLibre's own `.maplibregl-map { position: relative }` must not beat the container's
  // `absolute inset-0`, which would leave it no height.
  const container = await map.locator(".maplibregl-map").boundingBox();
  expect(container?.height, "the map container's height").toBeGreaterThan(100);
  await expect(admin.getByRole("heading", { name: "Nie udało się wczytać mapy" })).toBeHidden();
  expect(await cspViolations()).toEqual([]);
});
