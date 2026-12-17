import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import {
  addItem,
  chooseFromListMenu,
  itemRow,
  makeList,
  openBought,
  openDetails,
  openLive,
  setCategoryOrder,
  tickItem,
  unique,
} from "./support/shopping-list.ts";

test("a Child edits a Parent's item but can't delete it, and clears every bought item", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const listName = unique("Na weekend");
  const listId = await makeList(parent, listName);
  const parentsItem = unique("Masło");
  const parentsBought = unique("Jajka");
  const childsItem = unique("Sok");
  await addItem(parent, listId, parentsItem);
  await tickItem(parent, await addItem(parent, listId, parentsBought));
  await addItem(child, listId, childsItem);

  await openLive(child, `/shopping-list/${listId}`);
  await expect(child.getByRole("heading", { level: 1, name: listName })).toBeVisible();

  await test.step("the Parent's item opens to edit, with no Delete", async () => {
    const details = await openDetails(child, parentsItem);
    await expect(details.getByRole("button", { name: "Zapisz pozycję" })).toBeVisible();
    await expect(details.getByRole("button", { name: "Usuń pozycję" })).toHaveCount(0);
    await details.getByRole("button", { name: "Anuluj" }).click();
    await expect(details).toBeHidden();
  });

  await test.step("the Child's own item opens with Delete", async () => {
    const details = await openDetails(child, childsItem);
    await expect(details.getByRole("button", { name: "Usuń pozycję" })).toBeVisible();
    await details.getByRole("button", { name: "Anuluj" }).click();
    await expect(details).toBeHidden();
  });

  await test.step("the Child clears the bought items, the Parent's included", async () => {
    // Clear bought items sits at the foot of the Bought group, which starts closed.
    await expect(child.getByRole("button", { name: "Usuń kupione" })).toBeHidden();
    await openBought(child);
    await child.getByRole("button", { name: "Usuń kupione" }).click();
    const confirm = child.getByRole("dialog", { name: "Usunąć 1 kupioną pozycję?" });
    await expect(confirm).toContainText("także te dodane przez innych");
    await confirm.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(child.getByRole("checkbox", { name: parentsBought, exact: true })).toBeHidden();
    await expect(child.getByRole("button", { name: "Usuń kupione" })).toBeHidden();
    await expect(child.getByRole("checkbox", { name: parentsItem, exact: true })).toBeVisible();
    await expect(child.getByRole("checkbox", { name: childsItem, exact: true })).toBeVisible();
  });
});

test("quick add puts several names on the list at once", async ({ browser }) => {
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  const listName = unique("Szybkie");
  const listId = await makeList(parent, listName);
  const names = [unique("Pomidory"), unique("Ogórki"), unique("Papryka")];

  await openLive(parent, `/shopping-list/${listId}`);
  await chooseFromListMenu(parent, "Dodaj kilka pozycji");
  const dialog = parent.getByRole("dialog", { name: "Dodaj kilka pozycji" });
  const field = dialog.getByLabel("Pozycje, każda w osobnym wierszu");
  await field.fill(names.join("\n"));
  await expectTouchFriendly(parent);
  await dialog.getByRole("button", { name: "Dodaj wszystkie" }).click();
  await expect(dialog).toBeHidden();

  // Quick-added items all go under Other.
  const other = parent.getByRole("list", { name: "Inne" });
  for (const name of names) {
    await expect(other.getByRole("checkbox", { name, exact: true })).toBeVisible();
  }
  await expect(itemRow(parent, names[0] ?? "")).toBeVisible();
});

test("a category order change regroups another member's open list without reloading", async ({
  browser,
}, testInfo) => {
  // The order is the whole family's, which every test shares: changed from one project only, so
  // the phone and desktop runs don't move it under each other.
  test.skip(testInfo.project.name !== "desktop", "The family's one order is changed once");
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  await setCategoryOrder(anna, ["dairy", "bakery"]);
  const listName = unique("Śniadanie");
  const listId = await makeList(anna, listName);
  await addItem(anna, listId, unique("Ser"), { category: "dairy" });
  await addItem(anna, listId, unique("Bułki"), { category: "bakery" });
  const groups = ben.getByRole("heading", { level: 3 });

  await openLive(ben, `/shopping-list/${listId}`);
  await expect(groups).toHaveText(["Nabiał", "Pieczywo"]);

  await openLive(anna, "/shopping-list");
  await anna.getByRole("link", { name: "Kolejność kategorii" }).click();
  const order = anna.getByRole("list", { name: "Kolejność kategorii" }).getByRole("listitem");
  await expect(order.first()).toHaveText("Nabiał");
  await expectTouchFriendly(anna);

  await anna.getByRole("button", { name: "Przesuń w dół: Nabiał" }).click();
  await expect(order.nth(0)).toHaveText("Pieczywo");
  await expect(order.nth(1)).toHaveText("Nabiał");
  await expect(groups).toHaveText(["Pieczywo", "Nabiał"]);
});
