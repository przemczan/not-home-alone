import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { makeList, makeListOnScreen, openLive, unique } from "./support/shopping-list.ts";

test("a private list shows only for its owner until shared, then archives for both", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  const listName = unique("Prezenty");

  await openLive(anna, "/shopping-list");
  await openLive(ben, "/shopping-list");
  await expect(ben.getByRole("heading", { name: "Listy zakupów" })).toBeVisible();

  await test.step("A makes a private list, which B doesn't see", async () => {
    await makeListOnScreen(anna, listName, { private: true });
    // The list opens once made; back on the lists screen, its row says it is private.
    await anna.getByRole("link", { name: "Wszystkie listy" }).click();
    await expectTouchFriendly(anna);
    const annasLists = anna.getByRole("list", { name: "Listy zakupów" });
    const link = annasLists.getByRole("link", { name: listName });
    await expect(link).toBeVisible();
    await expect(link.getByRole("img", { name: "Prywatna" })).toBeVisible();

    // No event reaches B, so B loads the lists again to be sure the server keeps it from them.
    await openLive(ben, "/shopping-list");
    await expect(ben.getByRole("heading", { name: "Listy zakupów" })).toBeVisible();
    await expect(ben.getByRole("link", { name: listName })).toHaveCount(0);
  });

  await test.step("A shares it, which shows on B's lists screen", async () => {
    await anna.getByRole("link", { name: listName }).click();
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    await anna.getByRole("button", { name: "Opcje listy" }).click();
    await anna.getByRole("menuitem", { name: "Udostępnij rodzinie" }).click();
    const confirm = anna.getByRole("dialog", { name: `Udostępnić rodzinie: ${listName}?` });
    await expect(confirm).toContainText("Tego nie da się cofnąć");
    await confirm.getByRole("button", { name: "Udostępnij", exact: true }).click();
    await expect(confirm).toBeHidden();

    const bensLists = ben.getByRole("list", { name: "Listy zakupów" });
    const link = bensLists.getByRole("link", { name: listName });
    await expect(link).toBeVisible();
    await expect(link.getByRole("img", { name: "Prywatna" })).toHaveCount(0);
  });

  await test.step("A archives it, which moves to Archived on B's lists screen", async () => {
    await anna.getByRole("button", { name: "Opcje listy" }).click();
    await anna.getByRole("menuitem", { name: "Zarchiwizuj" }).click();
    const notice = anna.getByRole("status").filter({ hasText: "Ta lista jest zarchiwizowana." });
    await expect(notice).toBeVisible();
    await expect(notice.getByRole("button", { name: "Przywróć" })).toBeVisible();
    await expect(anna.getByLabel("Nazwa pozycji")).toBeHidden();

    await expect(
      ben.getByRole("list", { name: "Listy zakupów" }).getByRole("link", { name: listName }),
    ).toHaveCount(0);
    await ben.getByText("Zarchiwizowane", { exact: true }).click();
    await expect(
      ben.getByRole("list", { name: "Zarchiwizowane" }).getByRole("link", { name: listName }),
    ).toBeVisible();
    await expectTouchFriendly(ben);
  });
});

test("a Parent deletes a Child's list, which goes from the Child's screen", async ({ browser }) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const listName = unique("Szkoła");
  const listId = await makeList(child, listName);

  await openLive(child, `/shopping-list/${listId}`);
  await openLive(parent, `/shopping-list/${listId}`);
  await expect(child.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  await expect(parent.getByRole("heading", { level: 1, name: listName })).toBeVisible();

  await test.step("the Child, who made it, may delete it too", async () => {
    await child.getByRole("button", { name: "Opcje listy" }).click();
    await expect(child.getByRole("menuitem", { name: "Usuń listę" })).toBeVisible();
    await child.keyboard.press("Escape");
  });

  await test.step("the Parent deletes it, and both are back on the lists", async () => {
    await parent.getByRole("button", { name: "Opcje listy" }).click();
    await parent.getByRole("menuitem", { name: "Usuń listę" }).click();
    const confirm = parent.getByRole("dialog", { name: `Usunąć listę: ${listName}?` });
    await expectTouchFriendly(parent);
    await confirm.getByRole("button", { name: "Usuń", exact: true }).click();

    await expect(parent.getByRole("heading", { level: 1, name: "Listy zakupów" })).toBeVisible();
    await expect(child.getByRole("heading", { level: 1, name: "Listy zakupów" })).toBeVisible();
    await expect(child).toHaveURL(/\/shopping-list$/);
    await expect(child.getByRole("link", { name: listName })).toHaveCount(0);
  });
});
