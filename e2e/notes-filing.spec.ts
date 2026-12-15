import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { memberIdByUsername, signedInFamily } from "./support/family.ts";
import { apiHeaders, ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly, isPhone } from "./support/layout.ts";
import { makeNote, noteCard, shareNote } from "./support/notes.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";

/** The tabs of a member's notebook: All notes, No folder, their folders and Archive. */
function folderBar(page: Page) {
  return page.getByRole("navigation", { name: "Foldery" });
}

/**
 * Makes a folder of the colour through the "New folder" form: a sheet from the screen's foot on a
 * phone, a dialog in the middle from 768px. The screen then shows it.
 */
async function makeFolder(page: Page, name: string, colour: string): Promise<void> {
  // Beside the tabs, as an icon alone on a phone, its name its label.
  await page.getByRole("button", { name: "Nowy folder" }).click();
  const dialog = page.getByRole("dialog", { name: "Nowy folder" });
  await expect(dialog).toBeVisible();
  // Measured once the sheet or dialog has finished opening.
  await expectTouchFriendly(page);
  await expectFormOpensForTheWidth(page, dialog);

  // Made without a name, the form says so at the field and puts the focus there.
  await dialog.getByRole("button", { name: "Utwórz folder" }).click();
  await expect(dialog.getByText("Nadaj folderowi nazwę.")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Nazwa" })).toBeFocused();

  await dialog.getByRole("textbox", { name: "Nazwa" }).fill(name);
  await dialog
    .getByRole("radiogroup", { name: "Kolor" })
    .getByRole("radio", { name: colour })
    .click();
  await dialog.getByRole("button", { name: "Utwórz folder" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`^${ORIGIN}/notes\\?folder=`));
  await expect(folderBar(page).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
}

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

/** Opens the actions menu of the note's card. */
async function openNoteActions(page: Page, title: string): Promise<void> {
  await noteCard(page, title).getByRole("button", { name: "Działania na notatce" }).click();
}

/** Files the note in the folder through its card's "Move to folder" dialog. */
async function moveToFolder(page: Page, title: string, folder: string): Promise<void> {
  await openNoteActions(page, title);
  await page.getByRole("menuitem", { name: "Przenieś do folderu" }).click();
  const dialog = page.getByRole("dialog", { name: "Przenieś do folderu" });
  await dialog.getByRole("radio", { name: folder }).click();
  await dialog.getByRole("button", { name: "Przenieś" }).click();
  await expect(dialog).toBeHidden();
}

test("one member files a shared note for themselves alone, and its owner's colour and sharing reach them live", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const title = unique("Lista prezentów");
  const benOwn = unique("Zadanie domowe");
  const folder = unique("Święta");
  const noteId = await makeNote(anna, title, unique("Książka dla babci"));
  await makeNote(ben, benOwn, unique("Matematyka"));

  await test.step("A shares the note", async () => {
    await shareNote(anna, noteId);
    await openLive(ben, "/notes");
    await expect(
      ben.getByRole("list", { name: "Notatki" }).getByRole("link", { name: title }),
    ).toBeVisible();
  });

  await test.step("B makes a folder, files A's note in it, pins it and archives a note of their own", async () => {
    await makeFolder(ben, folder, "Zielony");
    await expect(ben.getByText(`Folder ${folder} jest pusty`)).toBeVisible();

    await folderBar(ben).getByRole("link", { name: "Wszystkie notatki" }).click();
    await moveToFolder(ben, title, folder);

    await openNoteActions(ben, title);
    await ben.getByRole("menuitem", { name: "Przypnij" }).click();
    await expect(
      ben.getByRole("region", { name: "Przypięte" }).getByRole("link", { name: title }),
    ).toBeVisible();

    await openNoteActions(ben, benOwn);
    await ben.getByRole("menuitem", { name: "Archiwizuj" }).click();
    await expect(ben.getByRole("link", { name: benOwn })).toHaveCount(0);
    await expect(ben.getByText(`Zarchiwizowano notatkę ${benOwn}.`)).toBeVisible();
    await folderBar(ben).getByRole("link", { name: "Archiwum" }).click();
    await expect(folderBar(ben).getByRole("link", { name: "Archiwum" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(ben.getByRole("link", { name: benOwn })).toBeVisible();
    await expect(ben.getByRole("link", { name: title })).toHaveCount(0);

    await folderBar(ben).getByRole("link", { name: folder }).click();
    await expect(
      ben.getByRole("region", { name: "Przypięte" }).getByRole("link", { name: title }),
    ).toBeVisible();
  });

  await test.step("A's notes are as they were: no pin, no folder of B's", async () => {
    await openLive(anna, "/notes");
    await expect(
      anna.getByRole("list", { name: "Notatki" }).getByRole("link", { name: title }),
    ).toBeVisible();
    await expect(anna.getByRole("region", { name: "Przypięte" })).toHaveCount(0);
    await expect(folderBar(anna).getByRole("link", { name: folder })).toHaveCount(0);
    await expect(anna.getByRole("button", { name: `Folder ${folder}` })).toHaveCount(0);
  });

  await test.step("A recolours the note, and B's card takes the colour without a reload", async () => {
    await expect(noteCard(ben, title)).toHaveClass(/\bbg-card\b/);
    await openLive(anna, `/notes/${noteId}`);
    const colours = anna.getByRole("radiogroup", { name: "Kolor" });
    await colours.getByRole("radio", { name: "Niebieski" }).click();
    await expect(colours.getByRole("radio", { name: "Niebieski" })).toBeChecked();
    await expect(noteCard(ben, title)).toHaveClass(/\bbg-member-blue-subtle\b/);
  });

  await test.step("A makes the note private, and it leaves B's folder", async () => {
    await anna.getByRole("switch", { name: "Udostępnij rodzinie" }).click();
    await expect(anna.getByRole("switch", { name: "Udostępnij rodzinie" })).not.toBeChecked();
    await expect(ben.getByRole("link", { name: title })).toHaveCount(0);
  });

  await test.step("A shares it again, and it is back in B's folder, pinned", async () => {
    await anna.getByRole("switch", { name: "Udostępnij rodzinie" }).click();
    await expect(anna.getByRole("switch", { name: "Udostępnij rodzinie" })).toBeChecked();
    await expect(
      ben.getByRole("region", { name: "Przypięte" }).getByRole("link", { name: title }),
    ).toBeVisible();
    await expect(noteCard(ben, title)).toHaveClass(/\bbg-member-blue-subtle\b/);
  });
});

test("a member who may only view notes files one in a folder, but has no say on its colour", async ({
  browser,
}) => {
  const [anna, cara] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const caraId = await memberIdByUsername(anna, await displayNameOf(cara));
  const permission = await anna.request.put(`/api/v1/members/${caraId}/permissions`, {
    headers: apiHeaders,
    data: { permissions: { notes: "view" } },
  });
  expect(permission.status(), "making notes view-only for the Child").toBe(200);
  const title = unique("Plan dnia");
  const folder = unique("Szkoła");
  const noteId = await makeNote(anna, title, unique("Basen o 16"));
  await shareNote(anna, noteId);

  await openLive(cara, "/notes");
  await expect(cara.getByRole("link", { name: title })).toBeVisible();

  await test.step("they make a folder and file the note in it", async () => {
    await makeFolder(cara, folder, "Pomarańczowy");
    await folderBar(cara).getByRole("link", { name: "Wszystkie notatki" }).click();
    await moveToFolder(cara, title, folder);
    await folderBar(cara).getByRole("link", { name: folder }).click();
    await expect(
      cara.getByRole("list", { name: "Notatki" }).getByRole("link", { name: title }),
    ).toBeVisible();
  });

  await test.step("the card's menu offers no colour", async () => {
    await openNoteActions(cara, title);
    await expect(cara.getByRole("menuitem", { name: "Przenieś do folderu" })).toBeVisible();
    await expect(cara.getByRole("menuitem", { name: "Przypnij" })).toBeVisible();
    await expect(cara.getByRole("menuitem", { name: "Kolor", exact: true })).toHaveCount(0);
    await cara.keyboard.press("Escape");
  });

  await test.step("the note's page has its actions but no colour", async () => {
    await cara.getByRole("link", { name: title }).click();
    await expect(cara.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(cara.getByRole("button", { name: "Działania na notatce" })).toBeVisible();
    await expect(cara.getByRole("radiogroup", { name: "Kolor" })).toHaveCount(0);
  });
});
