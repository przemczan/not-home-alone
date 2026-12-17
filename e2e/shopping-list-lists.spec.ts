import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders, ORIGIN } from "./support/instance.ts";
import { expectFormOpensForTheWidth, expectTouchFriendly } from "./support/layout.ts";
import {
  addItem,
  chooseFromListMenu,
  makeList,
  openLive,
  tickItem,
  unique,
} from "./support/shopping-list.ts";

test("a list is made in the New list form, opens once made, and is renamed in a form", async ({
  browser,
}) => {
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  const listName = unique("Na grilla");
  const newName = unique("Grill w sobotę");

  await openLive(parent, "/shopping-list");

  await test.step("Cancel makes nothing", async () => {
    await parent.getByRole("button", { name: "Nowa lista" }).first().click();
    const dialog = parent.getByRole("dialog", { name: "Nowa lista" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: "Nazwa listy" }).fill(listName);
    await dialog.getByRole("button", { name: "Anuluj" }).click();
    await expect(dialog).toBeHidden();
    await expect(parent).toHaveURL(`${ORIGIN}/shopping-list`);
    await expect(parent.getByRole("link", { name: listName })).toHaveCount(0);
  });

  await test.step("the list is made and opens", async () => {
    await parent.getByRole("button", { name: "Nowa lista" }).first().click();
    const dialog = parent.getByRole("dialog", { name: "Nowa lista" });
    await expect(dialog).toBeVisible();
    // Measured once the sheet or dialog has finished opening.
    await expectTouchFriendly(parent);
    await expectFormOpensForTheWidth(parent, dialog);

    // Made without a name, the form says so at the field.
    await dialog.getByRole("button", { name: "Utwórz listę" }).click();
    await expect(dialog.getByText("Podaj nazwę listy.")).toBeVisible();

    await dialog.getByRole("textbox", { name: "Nazwa listy" }).fill(listName);
    await dialog.getByRole("button", { name: "Utwórz listę" }).click();
    await expect(dialog).toBeHidden();
    await expect(parent).toHaveURL(new RegExp(`^${ORIGIN}/shopping-list/[0-9a-f-]+$`));
    await expect(parent.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  });

  await test.step("the list is renamed", async () => {
    await chooseFromListMenu(parent, "Zmień nazwę listy");
    const dialog = parent.getByRole("dialog", { name: "Zmień nazwę listy" });
    await expect(dialog).toBeVisible();
    await expectTouchFriendly(parent);
    await expectFormOpensForTheWidth(parent, dialog);
    const field = dialog.getByRole("textbox", { name: "Nazwa listy" });
    await expect(field).toHaveValue(listName);
    await field.fill(newName);
    await dialog.getByRole("button", { name: "Zapisz nazwę" }).click();
    await expect(dialog).toBeHidden();
    await expect(parent.getByRole("heading", { level: 1, name: newName })).toBeVisible();
  });
});

test("the admin deletes lists with items, ticked items and history from both menus", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  /** A list made by the admin, with an item to buy, one ticked and unticked and one bought. */
  async function filledList(name: string): Promise<string> {
    const listId = await makeList(admin, name);
    await addItem(admin, listId, unique("Chleb"));
    const unticked = await addItem(admin, listId, unique("Ser"));
    await tickItem(admin, unticked);
    const untick = await admin.request.delete(`/api/v1/shopping-list/items/${unticked}/bought`, {
      headers: apiHeaders,
    });
    expect(untick.status(), "unticking an item").toBe(200);
    // Ticked on a shared list, so it is in the family's history too.
    await tickItem(admin, await addItem(admin, listId, unique("Mleko")));
    return listId;
  }
  const fromRow = unique("Na działkę");
  const fromList = unique("Na urodziny");
  await filledList(fromRow);
  const fromListId = await filledList(fromList);

  await openLive(admin, "/shopping-list");

  await test.step("Keep it keeps the list", async () => {
    await admin.getByRole("button", { name: `Opcje listy ${fromRow}` }).click();
    await admin.getByRole("menuitem", { name: "Usuń listę" }).click();
    const confirm = admin.getByRole("dialog", { name: `Usunąć listę: ${fromRow}?` });
    await confirm.getByRole("button", { name: "Zostaw" }).click();
    await expect(confirm).toBeHidden();
    await expect(admin.getByRole("link", { name: new RegExp(`^${fromRow}`) })).toBeVisible();
  });

  await test.step("the lists screen's row menu deletes it", async () => {
    await admin.getByRole("button", { name: `Opcje listy ${fromRow}` }).click();
    await admin.getByRole("menuitem", { name: "Usuń listę" }).click();
    const confirm = admin.getByRole("dialog", { name: `Usunąć listę: ${fromRow}?` });
    await expect(confirm).toContainText("Lista i wszystkie jej pozycje znikną na dobre.");
    await confirm.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(admin.getByRole("link", { name: new RegExp(`^${fromRow}`) })).toHaveCount(0);
  });

  await test.step("the list's own menu deletes it and goes back to the lists", async () => {
    await admin.goto(`/shopping-list/${fromListId}`);
    await expect(admin.getByRole("heading", { level: 1, name: fromList })).toBeVisible();
    await chooseFromListMenu(admin, "Usuń listę");
    const confirm = admin.getByRole("dialog", { name: `Usunąć listę: ${fromList}?` });
    await confirm.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(admin).toHaveURL(`${ORIGIN}/shopping-list`);
    await expect(admin.getByRole("link", { name: new RegExp(`^${fromList}`) })).toHaveCount(0);
  });
});
