import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly, isPhone } from "./support/layout.ts";
import { openLive, unique } from "./support/shopping-list.ts";

/** A form opens as a bottom sheet on a phone and as a centred dialog from 768px (spec.md › Forms). */
async function expectFormOpensForTheWidth(page: Page, form: Locator): Promise<void> {
  const viewport = page.viewportSize();
  const box = await form.boundingBox();
  if (viewport === null || box === null) throw new Error("The form has no box on the page");
  if (isPhone(page)) {
    expect(box.y + box.height, "the sheet's foot").toBeCloseTo(viewport.height, 0);
    expect(box.width, "the sheet's width").toBeCloseTo(viewport.width, 0);
  } else {
    expect(box.y + box.height, "the dialog's foot").toBeLessThan(viewport.height);
    expect(box.width, "the dialog's width").toBeLessThanOrEqual(560);
  }
}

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
    await parent.getByRole("button", { name: "Zmień nazwę listy" }).click();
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
