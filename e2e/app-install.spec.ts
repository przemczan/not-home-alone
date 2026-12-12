import { expect, test, type Page } from "@playwright/test";

interface ManifestIcon {
  readonly src: string;
  readonly sizes: string;
  readonly type: string;
}

/** The manifest's icons, which this test fetches. */
function iconsOf(manifest: unknown): ManifestIcon[] {
  if (typeof manifest !== "object" || manifest === null || !("icons" in manifest)) return [];
  const icons: unknown = manifest.icons;
  if (!Array.isArray(icons)) return [];
  return icons.filter(
    (icon: unknown): icon is ManifestIcon =>
      typeof icon === "object" &&
      icon !== null &&
      "src" in icon &&
      typeof icon.src === "string" &&
      "sizes" in icon &&
      typeof icon.sizes === "string" &&
      "type" in icon &&
      typeof icon.type === "string",
  );
}

/** The heading the signed-out app shows once the server answers. */
const SIGN_IN_HEADING = "Zaloguj się";

async function expectPngAt(page: Page, url: string, size: number): Promise<void> {
  const response = await page.request.get(url);
  expect(response.status(), url).toBe(200);
  expect(response.headers()["content-type"], url).toBe("image/png");
  const png = await response.body();
  expect(png.toString("ascii", 12, 16), url).toBe("IHDR");
  expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, url).toEqual({
    width: size,
    height: size,
  });
}

/** Opens the app and waits until its service worker controls the page, which takes a reload. */
async function openControlledByServiceWorker(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}

test("Chromium finds the app installable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: SIGN_IN_HEADING })).toBeVisible();
  const cdp = await page.context().newCDPSession(page);

  // The manifest's icons and the service worker load after the page; poll until they have.
  await expect
    .poll(async () => (await cdp.send("Page.getInstallabilityErrors")).installabilityErrors)
    .toEqual([]);
});

test("the manifest's icons and the apple-touch-icon are PNGs at their stated sizes", async ({
  page,
}) => {
  await page.goto("/");
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(manifestUrl).toBe("/manifest.webmanifest");
  const manifestResponse = await page.request.get("/manifest.webmanifest");
  expect(manifestResponse.headers()["content-type"]).toContain("application/manifest+json");
  const icons = iconsOf(await manifestResponse.json());

  expect(icons.length).toBeGreaterThan(0);
  for (const icon of icons) {
    expect(icon.type).toBe("image/png");
    await expectPngAt(page, icon.src, Number(icon.sizes.split("x")[0]));
  }

  const appleTouchIcon = page.locator('link[rel="apple-touch-icon"]');
  await expect(appleTouchIcon).toHaveAttribute("sizes", "180x180");
  await expectPngAt(page, (await appleTouchIcon.getAttribute("href")) ?? "", 180);
});

test("once the service worker controls the page, the app opens offline", async ({
  page,
  context,
}) => {
  await openControlledByServiceWorker(page);

  await context.setOffline(true);
  try {
    await page.reload();
    // The app's own header: the shell rendered, though its API calls wait for the signal.
    await expect(page.getByRole("banner")).toContainText("NotHomeAlone");
  } finally {
    await context.setOffline(false);
  }
});

test("the service worker never answers the API", async ({ page }) => {
  await openControlledByServiceWorker(page);
  const apiResponses: { url: string; fromServiceWorker: boolean }[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname.startsWith("/api/")) {
      apiResponses.push({ url: response.url(), fromServiceWorker: response.fromServiceWorker() });
    }
  });

  await page.reload();
  await expect(page.getByRole("heading", { name: SIGN_IN_HEADING })).toBeVisible();

  expect(apiResponses.length).toBeGreaterThan(0);
  expect(apiResponses.filter((response) => response.fromServiceWorker)).toEqual([]);
});
