import { expect, test, type Page } from "@playwright/test";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders, firstAdmin } from "./support/instance.ts";
import { addItem, makeList, openLive, unique } from "./support/shopping-list.ts";

// Switching the module off switches it off for every test on the instance, so this file runs in
// a project of its own, after all the others (the `switching` project in playwright.config.ts).

const MODULE_NAME = "Lista zakupów";

/** Flips the module's switch in Settings › Modules, confirming the password if asked to. */
async function switchModule(admin: Page, on: boolean): Promise<void> {
  const toggle = admin.getByRole("switch", { name: MODULE_NAME });
  await toggle.click();
  const dialog = admin.getByRole("dialog", { name: "Potwierdź hasło" });
  const state = admin
    .getByRole("listitem")
    .filter({ has: toggle })
    .getByText(on ? "Włączony" : "Wyłączony", { exact: true });
  // A fresh sign-in needs no confirmation, but one may have aged by the time this runs.
  await expect(dialog.or(state)).toBeVisible();
  if (await dialog.isVisible()) {
    await dialog.getByLabel("Hasło").fill(firstAdmin().password);
    await dialog.getByRole("button", { name: "Potwierdź" }).click();
  }
  await expect(state).toBeVisible();
  if (on) await expect(toggle).toBeChecked();
  else await expect(toggle).not.toBeChecked();
}

test("switching the module off hides it from an open screen, and back on leaves the list as it was", async ({
  browser,
}) => {
  const [admin, ben] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "parent" },
  ]);
  try {
    const listName = unique("Na działkę");
    const item = unique("Węgiel");
    const listId = await makeList(ben, listName);
    await addItem(ben, listId, item);

    await openLive(ben, `/shopping-list/${listId}`);
    await expect(ben.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    const nav = ben.getByRole("navigation", { name: "Główne" });
    await expect(nav.getByRole("link", { name: MODULE_NAME })).toBeVisible();

    await admin.goto("/");
    await admin.getByRole("link", { name: "Ustawienia" }).click();
    await expect(admin.getByRole("heading", { name: "Moduły" })).toBeVisible();

    await test.step("off: B's screen loses the entry and says so", async () => {
      await switchModule(admin, false);
      await expect(
        ben.getByRole("heading", { name: `Moduł ${MODULE_NAME} jest wyłączony` }),
      ).toBeVisible();
      await expect(nav.getByRole("link", { name: MODULE_NAME })).toHaveCount(0);
      await expect(ben.getByRole("checkbox", { name: item })).toHaveCount(0);
    });

    await test.step("on again: the entry and B's list come back unchanged", async () => {
      await switchModule(admin, true);
      await expect(nav.getByRole("link", { name: MODULE_NAME })).toBeVisible();
      await expect(ben.getByRole("heading", { level: 1, name: listName })).toBeVisible();
      await expect(ben.getByRole("checkbox", { name: item })).not.toBeChecked();
    });
  } finally {
    // Whatever failed, the module is left on for whatever runs after.
    const response = await admin.request.put("/api/v1/modules/shopping-list/switch", {
      headers: apiHeaders,
      data: { on: true },
    });
    expect(response.status(), "switching the module back on").toBe(200);
  }
});
