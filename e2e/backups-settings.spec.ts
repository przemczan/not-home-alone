import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { goTo } from "./support/navigation.ts";

test("Settings › Backups shows the target as not set and takes a snapshot by hand", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  await admin.goto("/");
  await goTo(admin, "Ustawienia");
  await admin
    .getByRole("navigation", { name: "Sekcje ustawień" })
    .getByRole("link", { name: "Kopie zapasowe" })
    .click();

  await expect(admin.getByRole("heading", { level: 1, name: "Ustawienia" })).toBeVisible();
  await expect(admin.getByText("Nie ustawiono")).toBeVisible();
  await expect(admin.getByRole("group", { name: "Polecenie ustawienia folderu" })).toContainText(
    "sudo nothomealone backup-target",
  );
  await expect(admin.getByRole("button", { name: /przywr/i })).toHaveCount(0);
  await expectTouchFriendly(admin);

  await admin.getByRole("button", { name: "Zrób kopię teraz" }).click();
  await expect(admin.getByText("Migawka gotowa.")).toBeVisible();

  const manualSnapshot = admin
    .getByRole("listitem")
    .filter({ has: admin.getByText("Ręczna", { exact: true }) })
    .first();
  await expect(manualSnapshot.getByRole("group", { name: "Polecenie przywrócenia" })).toContainText(
    /sudo nothomealone restore \S+manual-\d{8}T\d{9}Z/,
  );
});
