import { expect, test, type Page } from "@playwright/test";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";

/** An item's row on a list's screen, found by its checkbox, whose name is the item's. */
function itemRow(page: Page, item: string) {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByRole("checkbox", { name: item, exact: true }) });
}

test("two Parents see each other's changes to a list without reloading", async ({ browser }) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  const annaName = await displayNameOf(anna);
  const benName = await displayNameOf(ben);
  const listName = unique("Zakupy");
  const item = unique("Mleko");

  await openLive(anna, "/shopping-list");
  await openLive(ben, "/shopping-list");
  await expect(ben.getByRole("heading", { name: "Listy zakupów" })).toBeVisible();

  await test.step("A makes a list, which shows on B's lists screen", async () => {
    await anna.getByLabel("Nazwa listy").fill(listName);
    await anna.getByRole("button", { name: "Utwórz listę" }).click();
    const lists = ben.getByRole("list", { name: "Listy zakupów" });
    await expect(lists.getByRole("link", { name: listName })).toBeVisible();
    await expectTouchFriendly(ben);
  });

  await test.step("both open it", async () => {
    await ben.getByRole("link", { name: listName }).click();
    await anna.getByRole("link", { name: listName }).click();
    await expect(ben.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  });

  await test.step("B adds an item, which A sees as added by B", async () => {
    const field = ben.getByLabel("Nazwa pozycji");
    await field.fill(item);
    await field.press("Enter");
    await expect(field).toHaveValue("");
    await expect(itemRow(anna, item)).toContainText(`Dodane przez ${benName}`);
  });

  await test.step("A ticks it, which B sees as bought by A", async () => {
    // Clicked, not checked: the box shows the server's answer, so it changes only once that comes.
    await anna.getByRole("checkbox", { name: item, exact: true }).click();
    await expect(anna.getByRole("checkbox", { name: item, exact: true })).toBeChecked();
    await expect(itemRow(ben, item)).toContainText(`Kupione przez ${annaName}`);
    await expect(ben.getByRole("checkbox", { name: item, exact: true })).toBeChecked();
    await expectTouchFriendly(ben);
  });

  await test.step("B unticks it, which A sees unticked", async () => {
    await ben.getByRole("checkbox", { name: item, exact: true }).click();
    await expect(anna.getByRole("checkbox", { name: item, exact: true })).not.toBeChecked();
    await expect(itemRow(anna, item)).not.toContainText("Kupione przez");
  });

  await test.step("A renames the list, which B sees renamed", async () => {
    const newName = unique("Weekend");
    await anna.getByRole("button", { name: "Zmień nazwę listy" }).click();
    await anna.getByLabel("Nazwa listy").fill(newName);
    await expectTouchFriendly(anna);
    await anna.getByRole("button", { name: "Zapisz nazwę" }).click();
    await expect(ben.getByRole("heading", { level: 1, name: newName })).toBeVisible();
  });
});
