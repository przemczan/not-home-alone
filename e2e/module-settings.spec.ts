import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { goTo } from "./support/navigation.ts";

// Flipping a switch for real changes the instance every test shares, so that is left to
// shopping-list-switch.spec.ts; here the server's refusal is played back, and the switch stays.
test("Settings › Modules asks for the password when a switch needs it, and Cancel leaves it as it was", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  await admin.goto("/");
  await goTo(admin, "Ustawienia");
  await expect(admin.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeVisible();
  const toggle = admin.getByRole("switch", { name: "Lista zakupów" });
  await expect(toggle).toBeChecked();
  await expect(admin.getByRole("switch", { name: "Notatki" })).toBeChecked();
  await expectTouchFriendly(admin);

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
  await toggle.click();
  const dialog = admin.getByRole("dialog", { name: "Potwierdź hasło" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Hasło", { exact: true })).toBeFocused();
  await expectTouchFriendly(admin);

  await dialog.getByRole("button", { name: "Anuluj" }).click();
  await expect(dialog).toBeHidden();
  await expect(toggle).toBeChecked();
});
