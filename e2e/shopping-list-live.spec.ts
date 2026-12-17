import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import {
  chooseFromListMenu,
  displayNameOf,
  itemRow,
  makeListOnScreen,
  openBought,
  openDetails,
  openLive,
  unique,
} from "./support/shopping-list.ts";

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
    await makeListOnScreen(anna, listName);
    const lists = ben.getByRole("list", { name: "Listy zakupów" });
    await expect(lists.getByRole("link", { name: listName })).toBeVisible();
    await expectTouchFriendly(ben);
  });

  // A is on it already: a list opens once made.
  await test.step("both open it", async () => {
    await ben.getByRole("link", { name: listName }).click();
    await expect(ben.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  });

  await test.step("B adds an item, which A sees as added by B", async () => {
    const field = ben.getByLabel("Nazwa pozycji");
    await field.fill(item);
    await field.press("Enter");
    await expect(field).toHaveValue("");
    // The field keeps focus after Enter, and the family's favourites may open over the items.
    await field.press("Escape");
    await expect(
      itemRow(anna, item).getByRole("img", { name: `Dodane przez ${benName}` }),
    ).toBeVisible();
  });

  await test.step("A ticks it, which B sees as bought by A", async () => {
    // Clicked, not checked: the box shows the server's answer, so it changes only once that comes.
    await anna.getByRole("checkbox", { name: item, exact: true }).click();
    // A ticked item goes to the Bought group, which starts closed.
    await openBought(anna);
    await openBought(ben);
    await expect(anna.getByRole("checkbox", { name: item, exact: true })).toBeChecked();
    await expect(ben.getByRole("checkbox", { name: item, exact: true })).toBeChecked();
    await expectTouchFriendly(ben);
    // The row shows who added it; its details who bought it too.
    const details = await openDetails(ben, item);
    await expect(details).toContainText(`Kupione przez ${annaName}`);
    await details.getByRole("button", { name: "Anuluj" }).click();
    await expect(details).toBeHidden();
  });

  await test.step("B unticks it, which A sees unticked", async () => {
    await ben.getByRole("checkbox", { name: item, exact: true }).click();
    await expect(anna.getByRole("checkbox", { name: item, exact: true })).not.toBeChecked();
  });

  await test.step("A renames the list, which B sees renamed", async () => {
    const newName = unique("Weekend");
    await chooseFromListMenu(anna, "Zmień nazwę listy");
    await anna.getByLabel("Nazwa listy").fill(newName);
    await expectTouchFriendly(anna);
    await anna.getByRole("button", { name: "Zapisz nazwę" }).click();
    await expect(ben.getByRole("heading", { level: 1, name: newName })).toBeVisible();
  });

  await test.step("B edits the item's quantity and note, which A sees without reloading", async () => {
    const details = await openDetails(ben, item);
    await details.getByLabel("Ilość").fill("2");
    await details.getByRole("combobox", { name: "Jednostka" }).selectOption({ label: "l" });
    await details.getByLabel("Notatka").fill("Bez laktozy");
    await expectTouchFriendly(ben);
    await details.getByRole("button", { name: "Zapisz pozycję" }).click();
    await expect(details).toBeHidden();
    await expect(itemRow(anna, item)).toContainText("2 l · Bez laktozy");
  });

  await test.step("A clears a bought item B added, which goes from B's screen", async () => {
    const bought = unique("Chleb");
    // Added and ticked on screen, so B's own page knows of it before it goes.
    const field = ben.getByLabel("Nazwa pozycji");
    await field.fill(bought);
    await field.press("Enter");
    // The field keeps focus after Enter, and the family's favourites may open over the items.
    await field.press("Escape");
    await ben.getByRole("checkbox", { name: bought, exact: true }).click();
    await expect(anna.getByRole("checkbox", { name: bought, exact: true })).toBeChecked();

    await anna.getByRole("button", { name: "Usuń kupione" }).click();
    const confirm = anna.getByRole("dialog", { name: "Usunąć 1 kupioną pozycję?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(ben.getByRole("checkbox", { name: bought, exact: true })).toBeHidden();
    // Only the bought one goes.
    await expect(ben.getByRole("checkbox", { name: item, exact: true })).toBeVisible();
  });

  await test.step("A deletes an item, which goes from B's screen", async () => {
    const details = await openDetails(anna, item);
    await details.getByRole("button", { name: "Usuń pozycję" }).click();
    const confirm = anna.getByRole("dialog", { name: `Usunąć: ${item}?` });
    await confirm.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(anna.getByRole("checkbox", { name: item, exact: true })).toBeHidden();
    await expect(ben.getByRole("checkbox", { name: item, exact: true })).toBeHidden();
  });
});
