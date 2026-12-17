import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { makeList, openBought, openDetails, openLive, unique } from "./support/shopping-list.ts";

test("a bought item is suggested with its unit, starred, and its history removed", async ({
  browser,
}) => {
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  const listName = unique("Codzienne");
  const listId = await makeList(parent, listName);
  const milk = unique("Milk");

  await openLive(parent, `/shopping-list/${listId}`);
  await expect(parent.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  const field = parent.getByRole("combobox", { name: "Nazwa pozycji" });

  await test.step("the Parent adds and ticks the item with its unit on a shared list", async () => {
    await field.fill(milk);
    await parent.getByRole("button", { name: "Więcej szczegółów" }).click();
    await parent.getByRole("combobox", { name: "Jednostka" }).selectOption("l");
    await parent.getByRole("button", { name: "Dodaj", exact: true }).click();
    await expect(field).toHaveValue("");
    // The ticked row moves to the bought list as a new element, which check() can't follow.
    await parent.getByRole("checkbox", { name: milk, exact: true }).click();
    await openBought(parent);
    await expect(
      parent.getByRole("list", { name: "Kupione" }).getByRole("checkbox", { name: milk }),
    ).toBeChecked();
    // Suggestions aren't live: they show on the next load.
    await parent.reload();
  });

  await test.step("typing part of its name suggests it, and choosing it fills the unit", async () => {
    await field.pressSequentially("mi");
    const option = parent.getByRole("option", { name: milk, exact: true });
    await expect(option).toBeVisible();
    await expectTouchFriendly(parent);
    await option.click();
    await expect(field).toHaveValue(milk);
    await parent.getByRole("button", { name: "Więcej szczegółów" }).click();
    await expect(parent.getByRole("combobox", { name: "Jednostka" })).toHaveValue("l");
    await field.fill("");
  });

  await test.step("the Parent stars it from its details", async () => {
    const details = await openDetails(parent, milk);
    await details.getByRole("button", { name: "Dodaj do ulubionych" }).click();
    await expect(details.getByRole("button", { name: "Usuń z ulubionych" })).toBeVisible();
    await details.getByRole("button", { name: "Anuluj" }).click();
    await expect(details).toBeHidden();
  });

  await test.step("it shows under Favourites and in the history", async () => {
    await parent.getByRole("link", { name: "Wszystkie listy" }).click();
    await parent.getByRole("link", { name: "Historia i ulubione" }).click();
    await expect(
      parent.getByRole("heading", { level: 1, name: "Historia i ulubione" }),
    ).toBeVisible();
    await expect(
      parent.getByRole("list", { name: "Ulubione" }).getByText(milk, { exact: true }),
    ).toBeVisible();
    const history = parent.getByRole("list", { name: "Historia", exact: true });
    await expect(history.getByText(milk, { exact: true })).toBeVisible();
    await expectTouchFriendly(parent);
  });

  await test.step("removing its history entry keeps the favourite", async () => {
    await parent.getByRole("button", { name: `Usuń z historii: ${milk}`, exact: true }).click();
    const confirm = parent.getByRole("dialog", { name: `Usunąć z historii: ${milk}?` });
    await expect(confirm).toContainText("Pozycja zostaje w ulubionych");
    await confirm.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(confirm).toBeHidden();

    await expect(
      parent.getByRole("list", { name: "Historia", exact: true }).getByText(milk, { exact: true }),
    ).toHaveCount(0);
    await expect(
      parent.getByRole("list", { name: "Ulubione" }).getByText(milk, { exact: true }),
    ).toBeVisible();
  });
});
