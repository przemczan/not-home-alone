import { apiMetaSchema } from "@nothomealone/contracts";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { MOCK_RELEASE_URL, MOCK_RELEASE_VERSION } from "./support/mock-github-release.ts";

test("Settings › Updates shows the version running and finds the latest release with Check now", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const meta = await admin.request.get("/api/meta");
  expect(meta.ok()).toBe(true);
  const { release } = apiMetaSchema.parse(await meta.json());

  await admin.goto("/settings/updates");

  await expect(admin.getByRole("heading", { level: 1, name: "Ustawienia" })).toBeVisible();
  await expect(admin.getByText(release, { exact: true })).toBeVisible();

  // The release check asks e2e/support/mock-github-release.ts, which answers MOCK_RELEASE_VERSION.
  const checked = admin.waitForResponse("/api/v1/updates/check");
  await admin.getByRole("button", { name: "Sprawdź teraz" }).click();
  expect((await checked).status()).toBe(200);

  await expect(admin.getByText(MOCK_RELEASE_VERSION, { exact: true })).toBeVisible();
  await expect(
    admin.getByRole("link", { name: "Informacje o wersji na GitHubie" }),
  ).toHaveAttribute("href", MOCK_RELEASE_URL);
  // The e2e server runs from the repository, no script install: nothing installs from Settings.
  await expect(admin.getByRole("button", { name: "Zainstaluj aktualizację" })).toHaveCount(0);
});
