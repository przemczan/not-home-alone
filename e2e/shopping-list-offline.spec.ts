import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectInOfflineCopy, expectOfflineDataCleared } from "./support/offline.ts";
import { openControlledByServiceWorker } from "./support/service-worker.ts";
import {
  addItem,
  displayNameOf,
  itemRow,
  makeList,
  openBought,
  openDetails,
  openLive,
  tickItem,
  unique,
} from "./support/shopping-list.ts";

test("a Parent changes a list offline, and the changes are sent once she is back online", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  const benName = await displayNameOf(ben);
  const listName = unique("Zakupy");
  const eggs = unique("Jajka");
  const cheese = unique("Ser");
  const milk = unique("Mleko");
  const bread = unique("Chleb");
  const listId = await makeList(anna, listName);
  await addItem(anna, listId, eggs);
  await addItem(anna, listId, cheese);
  await tickItem(anna, await addItem(anna, listId, milk));

  await test.step("A opens her lists, then the list, with the service worker in control", async () => {
    await openControlledByServiceWorker(anna);
    await openLive(anna, "/shopping-list");
    await anna
      .getByRole("list", { name: "Listy zakupów" })
      .getByRole("link", { name: listName })
      .click();
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    await expectInOfflineCopy(anna, [listName, eggs, cheese, milk]);
  });

  await test.step("offline, after a reload, A still sees the list's items and her lists", async () => {
    await anna.context().setOffline(true);
    await anna.reload();
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    await expect(anna.getByRole("checkbox", { name: eggs, exact: true })).not.toBeChecked();
    await expect(anna.getByRole("checkbox", { name: cheese, exact: true })).not.toBeChecked();
    // The device remembers the Bought group open from then on, offline too.
    await openBought(anna);
    await expect(
      anna.getByRole("list", { name: "Kupione" }).getByRole("checkbox", { name: milk }),
    ).toBeChecked();
    await expect(anna.getByText("Jesteś offline.", { exact: true })).toBeVisible();

    await anna.goto("/shopping-list");
    const lists = anna.getByRole("list", { name: "Listy zakupów" });
    await lists.getByRole("link", { name: listName }).click();
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  });

  await test.step("offline, A adds, ticks, edits and unticks; deleting needs a connection", async () => {
    const field = anna.getByLabel("Nazwa pozycji");
    await field.fill(bread);
    await field.press("Enter");
    await expect(field).toHaveValue("");
    // The field keeps focus after Enter, and the family's favourites may open over the items.
    await field.press("Escape");
    await expect(anna.getByRole("checkbox", { name: bread, exact: true })).toBeVisible();

    await anna.getByRole("checkbox", { name: eggs, exact: true }).click();
    await expect(
      anna.getByRole("list", { name: "Kupione" }).getByRole("checkbox", { name: eggs }),
    ).toBeChecked();

    const details = await openDetails(anna, cheese);
    const deleteButton = details.getByRole("button", { name: "Usuń pozycję" });
    await expect(deleteButton).toBeDisabled();
    await expect(deleteButton).toHaveAccessibleDescription("Wymaga połączenia z internetem");
    await details.getByLabel("Ilość").fill("3");
    await details.getByRole("button", { name: "Zapisz pozycję" }).click();
    await expect(details).toBeHidden();
    await expect(itemRow(anna, cheese)).toContainText("3");

    await anna.getByRole("checkbox", { name: milk, exact: true }).click();
    await expect(anna.getByRole("checkbox", { name: milk, exact: true })).not.toBeChecked();

    await expect(
      itemRow(anna, bread).getByRole("img", { name: "Czeka na wysłanie" }),
    ).toBeVisible();
    await expect(anna.getByText("Jesteś offline · 4 zmiany do wysłania")).toBeVisible();
  });

  await test.step("meanwhile B, online, ticks the eggs first and deletes the cheese", async () => {
    await openLive(ben, `/shopping-list/${listId}`);
    await expect(ben.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    await ben.getByRole("checkbox", { name: eggs, exact: true }).click();
    await openBought(ben);
    await expect(ben.getByRole("checkbox", { name: eggs, exact: true })).toBeChecked();

    const details = await openDetails(ben, cheese);
    await details.getByRole("button", { name: "Usuń pozycję" }).click();
    const confirm = ben.getByRole("dialog", { name: `Usunąć: ${cheese}?` });
    await confirm.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(ben.getByRole("checkbox", { name: cheese, exact: true })).toBeHidden();
  });

  await test.step("back online, A's changes are sent, and the one that can't apply is named", async () => {
    await anna.context().setOffline(false);
    await expect(anna.getByText(/^Jesteś offline/)).toBeHidden();
    await expect(
      anna.getByText(`Nie udało się zapisać 1 zmiany wprowadzonej offline: ${cheese}`),
    ).toBeVisible();
    await expect(anna.getByRole("checkbox", { name: bread, exact: true })).toBeVisible();
    await expect(anna.getByRole("checkbox", { name: cheese, exact: true })).toBeHidden();
    await expect(anna.getByRole("img", { name: "Czeka na wysłanie" })).toHaveCount(0);

    // The eggs stay bought by B, who ticked them first.
    await expect(anna.getByRole("checkbox", { name: eggs, exact: true })).toBeChecked();
    const details = await openDetails(anna, eggs);
    await expect(details).toContainText(`Kupione przez ${benName}`);
    await details.getByRole("button", { name: "Anuluj" }).click();
    await expect(details).toBeHidden();
  });

  await test.step("B sees A's changes without reloading", async () => {
    await expect(ben.getByRole("checkbox", { name: bread, exact: true })).toBeVisible();
    await expect(ben.getByRole("checkbox", { name: milk, exact: true })).not.toBeChecked();
    await expect(ben.getByRole("checkbox", { name: eggs, exact: true })).toBeChecked();
  });

  await test.step("A signs out, which empties the offline copy and outbox", async () => {
    await anna.getByRole("button", { name: /^Konto: / }).click();
    await anna.getByRole("menuitem", { name: "Wyloguj się" }).click();
    await expect(anna.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
    await expectOfflineDataCleared(anna);
  });
});
