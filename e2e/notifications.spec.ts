import { expect, test } from "./support/test.ts";
import { signedInMember } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { seedNotifications } from "./support/notifications.ts";

test("a member sees their unread notifications on the bell, opens one and marks the rest read", async ({
  browser,
}) => {
  const { page } = await signedInMember(browser, "parent");
  try {
    // Two of the shopping list's, in its own translations: the newer leads to the lists.
    await seedNotifications(page, [
      {
        type: "shopping-list.e2e",
        moduleKey: "shopping-list",
        namespace: "shopping-list",
        titleKey: "lists.title",
        bodyKey: "lists.openItemCount",
        params: { count: 2 },
        link: "/shopping-list",
        minutesAgo: 1,
      },
      {
        type: "shopping-list.e2e",
        moduleKey: "shopping-list",
        namespace: "shopping-list",
        titleKey: "name",
        minutesAgo: 5,
      },
    ]);
    await page.goto("/");

    const bell = page.getByRole("link", { name: /^Powiadomienia/ });
    await expect(bell).toHaveAccessibleName("Powiadomienia, 2 nieprzeczytane");
    await expect(bell).toHaveText("2");

    await bell.click();
    await expect(page.getByRole("heading", { name: "Powiadomienia", level: 1 })).toBeVisible();
    const rows = page.getByRole("list", { name: "Powiadomienia" }).getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.getByText("Nieprzeczytane:")).toHaveCount(2);
    await expect(rows.first()).toContainText("Listy zakupów");
    await expect(rows.first()).toContainText("2 pozycje do kupienia");
    await expectTouchFriendly(page);

    await test.step("opening one marks it read and opens its link", async () => {
      await rows.first().getByRole("button").click();
      await expect(page).toHaveURL(/\/shopping-list$/);
      await expect(bell).toHaveAccessibleName("Powiadomienia, 1 nieprzeczytane");
      await expect(bell).toHaveText("1");
    });

    await test.step("mark all as read clears the badge", async () => {
      await bell.click();
      await expect(rows.getByText("Nieprzeczytane:")).toHaveCount(1);
      await page.getByRole("button", { name: "Oznacz wszystkie jako przeczytane" }).click();
      await expect(rows.getByText("Nieprzeczytane:")).toHaveCount(0);
      await expect(bell).toHaveAccessibleName("Powiadomienia");
      await expect(bell).toHaveText("");
      await expect(
        page.getByRole("button", { name: "Oznacz wszystkie jako przeczytane" }),
      ).toHaveCount(0);
    });
  } finally {
    await page.context().close();
  }
});
