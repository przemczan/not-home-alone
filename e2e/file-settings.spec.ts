import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { goTo } from "./support/navigation.ts";

const settingsPath = "/api/v1/settings/files";

// The upload specs depend on the shared instance's size limit, so the save here is answered by
// the test with the values sent, and the server's settings stay as they are.
test("Settings › Files shows the limits and the free space, and checks what an admin types", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  await admin.goto("/");
  await goTo(admin, "Ustawienia");
  const loaded = admin.waitForResponse(
    (response) => response.url().endsWith(settingsPath) && response.request().method() === "GET",
  );
  await admin
    .getByRole("navigation", { name: "Sekcje ustawień" })
    .getByRole("link", { name: "Pliki" })
    .click();
  const settings: unknown = await (await loaded).json();

  await expect(admin.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeVisible();
  const sizeLimit = admin.getByLabel("Największy plik");
  await expect(sizeLimit).toHaveValue(/^\d+$/);
  await expect(admin.getByLabel("Rezerwa wolnego miejsca")).toHaveValue(/^\d+(,\d)?$/);
  await expect(admin.getByText(/^Wolne miejsce teraz: \d/)).toBeVisible();
  await expectTouchFriendly(admin);

  const saveLimits = admin
    .getByRole("region", { name: "Limity przesyłania" })
    .getByRole("button", { name: "Zapisz zmiany" });
  const saved = await sizeLimit.inputValue();
  await sizeLimit.fill("0");
  await saveLimits.click();
  await expect(sizeLimit).toHaveAccessibleDescription("Wpisz co najmniej 1 MB.");

  await admin.route(`**${settingsPath}`, async (route) =>
    route.request().method() === "PUT" ? route.fulfill({ json: settings }) : route.fallback(),
  );
  await sizeLimit.fill(saved);
  await saveLimits.click();
  await expect(admin.getByText("Zapisano limity przesyłania.")).toBeVisible();
});
