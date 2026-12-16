import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders, firstAdmin } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { goTo } from "./support/navigation.ts";
import { addItem, makeList, openLive, unique } from "./support/shopping-list.ts";

// Switching a module off switches it off for every test on the instance, so this file runs in
// a project of its own, after all the others (the `switching` project in playwright.config.ts).

const MODULE_NAME = "Lista zakupów";

/**
 * Flips the module's switch in Settings › Modules. The server is made to ask for the password
 * first, as it does once the sign-in has aged, and a wrong password is tried before the right one.
 */
async function switchModule(admin: Page, on: boolean): Promise<void> {
  await admin.route(
    "**/api/v1/modules/shopping-list/switch",
    (route) =>
      route.fulfill({
        status: 403,
        contentType: "application/problem+json",
        json: {
          // problemTypes.recentSignInRequired in @nothomealone/contracts.
          type: "/problems/recent-sign-in-required",
          title: "Recent sign-in required",
          status: 403,
        },
      }),
    { times: 1 },
  );
  const toggle = admin.getByRole("switch", { name: MODULE_NAME });
  await toggle.click();

  const dialog = admin.getByRole("dialog", { name: "Potwierdź hasło" });
  const password = dialog.getByLabel("Hasło", { exact: true });
  const confirm = dialog.getByRole("button", { name: "Potwierdź", exact: true });
  await password.fill("not the password");
  await confirm.click();
  await expect(dialog.getByText("To hasło jest nieprawidłowe. Spróbuj ponownie.")).toBeVisible();
  await expectTouchFriendly(admin);
  await password.fill(firstAdmin().password);
  await confirm.click();
  await expect(dialog).toBeHidden();

  const state = admin
    .getByRole("listitem")
    .filter({ has: toggle })
    .getByText(on ? "Włączony" : "Wyłączony", { exact: true });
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
    // B is on a phone, so the module's message is checked at that width too.
    await ben.setViewportSize({ width: 360, height: 780 });
    const listId = await makeList(ben, listName);
    await addItem(ben, listId, item);

    await openLive(ben, `/shopping-list/${listId}`);
    await expect(ben.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    const nav = ben.getByRole("navigation", { name: "Główne" });
    await expect(nav.getByRole("link", { name: MODULE_NAME })).toBeVisible();

    await admin.goto("/");
    await goTo(admin, "Ustawienia");
    await expect(admin.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeVisible();

    await test.step("off: B's screen loses the entry and says so", async () => {
      await switchModule(admin, false);
      await expect(ben.getByText(`Moduł ${MODULE_NAME} jest wyłączony`)).toBeVisible();
      await expect(nav.getByRole("link", { name: MODULE_NAME })).toHaveCount(0);
      await expect(ben.getByRole("checkbox", { name: item })).toHaveCount(0);
      await expectTouchFriendly(ben);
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

test("switching notes off takes their entry from an open screen's navigation, and back on brings it back", async ({
  browser,
}) => {
  const [admin, ben] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "parent" },
  ]);
  try {
    await openLive(ben, "/notes");
    const nav = ben.getByRole("navigation", { name: "Główne" });
    await expect(nav.getByRole("link", { name: "Notatki" })).toBeVisible();

    await admin.goto("/");
    await goTo(admin, "Ustawienia");
    const toggle = admin.getByRole("switch", { name: "Notatki" });
    const row = admin.getByRole("listitem").filter({ has: toggle });

    await toggle.click();
    await expect(row.getByText("Wyłączony", { exact: true })).toBeVisible();
    await expect(ben.getByText("Moduł Notatki jest wyłączony")).toBeVisible();
    await expect(nav.getByRole("link", { name: "Notatki" })).toHaveCount(0);
    // The other module stays.
    await expect(nav.getByRole("link", { name: MODULE_NAME })).toBeVisible();

    await toggle.click();
    await expect(row.getByText("Włączony", { exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Notatki" })).toBeVisible();
    await expect(ben.getByRole("heading", { level: 1, name: "Notatki" })).toBeVisible();
  } finally {
    const response = await admin.request.put("/api/v1/modules/notes/switch", {
      headers: apiHeaders,
      data: { on: true },
    });
    expect(response.status(), "switching notes back on").toBe(200);
  }
});

test("switching the module off takes its card from an open Today, and back on brings it back", async ({
  browser,
}) => {
  const [admin, ben] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "parent" },
  ]);
  const switchTo = async (on: boolean): Promise<void> => {
    const response = await admin.request.put("/api/v1/modules/shopping-list/switch", {
      headers: apiHeaders,
      data: { on },
    });
    expect(response.status(), `switching the module ${on ? "on" : "off"}`).toBe(200);
  };
  try {
    await openLive(ben, "/");
    const cards = ben.getByRole("list", { name: "Dziś w Twoich modułach" });
    const card = cards.getByRole("heading", { level: 2, name: "Do kupienia" });
    await expect(card).toBeVisible();

    await switchTo(false);
    await expect(card).toHaveCount(0);
    // The other modules' cards stay.
    await expect(cards.getByRole("heading", { level: 2 }).first()).toBeVisible();

    await switchTo(true);
    await expect(card).toBeVisible();
  } finally {
    await switchTo(true);
  }
});
