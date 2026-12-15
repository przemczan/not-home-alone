import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { makeNote, shareNote } from "./support/notes.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";

/** The note's text, a Tiptap editor; exact, as each checklist item's text is "Treść punktu". */
function textEditor(page: Page) {
  return page.getByRole("textbox", { name: "Treść", exact: true });
}

/** Adds a line at the end of the note's text, without saving it. */
async function appendText(page: Page, text: string): Promise<void> {
  await textEditor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(text);
}

/** Saves the note's title and text with the form's own button. */
async function saveNote(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Zapisz zmiany", exact: true }).click();
}

/** The banner naming the member whose save of the open note reached this screen. */
function savedByBanner(page: Page, name: string) {
  return page.getByRole("status").getByText(`Zapisał(a) ${name}`, { exact: true });
}

/** The panel a save refused because the note was saved since shows. */
function conflictPanel(page: Page) {
  return page.getByRole("region", { name: "Notatkę zapisano w trakcie Twojej edycji" });
}

/** The note's checklist. */
function checklist(page: Page) {
  return page.getByRole("list", { name: "Lista kontrolna" });
}

/** A checklist item's row, found by its checkbox, which the item's text names. */
function checklistRow(page: Page, text: string) {
  return checklist(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("checkbox", { name: text, exact: true }) });
}

/** The items' texts in the checklist's order. */
function itemTexts(page: Page): Promise<string[]> {
  return checklist(page)
    .getByRole("textbox", { name: "Treść punktu" })
    .evaluateAll((inputs) =>
      inputs.map((input) => (input instanceof HTMLInputElement ? input.value : "")),
    );
}

/**
 * Picks an action of the item's own menu, which its trigger names: another item's menu, just
 * chosen from, still fades out for a moment.
 */
async function itemAction(page: Page, text: string, action: string): Promise<void> {
  const menuName = `Więcej: ${text}`;
  await page.getByRole("button", { name: menuName }).click();
  await page.getByRole("menu", { name: menuName }).getByRole("menuitem", { name: action }).click();
}

test("two Parents save the same shared note: the other's save shows, and a conflict asks which to keep", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  const annaName = await displayNameOf(anna);
  const benName = await displayNameOf(ben);
  const title = unique("Plan weekendu");
  const noteId = await makeNote(anna, title, unique("Sobota: basen"));

  await test.step("A shares the note, and both open it", async () => {
    await shareNote(anna, noteId);
    await openLive(anna, `/notes/${noteId}`);
    await openLive(ben, `/notes/${noteId}`);
    await expect(anna.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(ben.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  await test.step("B saves, and A's open note shows B's text and who saved it", async () => {
    const benText = unique("Niedziela: obiad u babci");
    await appendText(ben, benText);
    await saveNote(ben);
    await expect(ben.getByRole("status").getByText("Zapisano")).toBeVisible();

    await expect(savedByBanner(anna, benName)).toBeVisible();
    await expect(textEditor(anna)).toContainText(benText);
    // B's own save shows no banner on B's screen.
    await expect(
      ben.getByRole("status").getByText(`Zapisał(a) ${benName}`, { exact: true }),
    ).toHaveCount(0);
  });

  await test.step("both edit, B saves first, and A saves theirs over it", async () => {
    const annaText = unique("Sobota: kino");
    const benText = unique("Niedziela: spacer");
    await appendText(anna, annaText);
    await appendText(ben, benText);
    await saveNote(ben);
    await expect(ben.getByRole("status").getByText("Zapisano")).toBeVisible();

    // A's changes stay, and the banner warns that saving will ask what to keep.
    await expect(
      anna
        .getByRole("status")
        .getByText(
          `${benName} zapisał(a) tę notatkę. Twoje zmiany nie są jeszcze zapisane: przy zapisie zapytamy, którą wersję zachować.`,
          { exact: true },
        ),
    ).toBeVisible();
    await expect(textEditor(anna)).toContainText(annaText);
    await expect(textEditor(anna)).not.toContainText(benText);

    await saveNote(anna);
    const conflict = conflictPanel(anna);
    await expect(conflict).toBeVisible();
    await expect(
      conflict.getByText(`Zapisał(a) ${benName} w trakcie Twojej edycji`, { exact: true }),
    ).toBeVisible();
    await expect(conflict.getByText(benText)).toBeVisible();
    await expect(textEditor(anna)).toContainText(annaText);
    await expectTouchFriendly(anna);

    await conflict.getByRole("button", { name: "Zapisz moją wersję" }).click();
    await expect(conflict).toBeHidden();
    await expect(anna.getByRole("status").getByText("Zapisano")).toBeVisible();
    await expect(textEditor(anna)).toContainText(annaText);
    await expect(textEditor(anna)).not.toContainText(benText);

    await expect(savedByBanner(ben, annaName)).toBeVisible();
    await expect(textEditor(ben)).toContainText(annaText);
    await expect(textEditor(ben)).not.toContainText(benText);
  });

  await test.step("the conflict again: A keeps theirs as a new note, which is private", async () => {
    const annaTitle = unique("Plan weekendu, moja wersja");
    const annaText = unique("Sobota: rowery");
    const benText = unique("Niedziela: teatr");
    await anna.getByLabel("Tytuł", { exact: true }).fill(annaTitle);
    await appendText(anna, annaText);
    await appendText(ben, benText);
    await saveNote(ben);
    await expect(ben.getByRole("status").getByText("Zapisano")).toBeVisible();

    await saveNote(anna);
    const conflict = conflictPanel(anna);
    await expect(conflict.getByText(benText)).toBeVisible();
    await conflict.getByRole("button", { name: "Zachowaj moją jako nową notatkę" }).click();

    await expect(anna.getByRole("heading", { level: 1, name: annaTitle })).toBeVisible();
    await expect(anna).not.toHaveURL(`${ORIGIN}/notes/${noteId}`);
    await expect(anna).toHaveURL(new RegExp(`^${ORIGIN}/notes/[^/]+$`));
    const newNoteId = new URL(anna.url()).pathname.split("/").at(-1) ?? "";
    await expect(textEditor(anna)).toContainText(annaText);
    await expect(textEditor(anna)).not.toContainText(benText);
    await expect(anna.getByRole("switch", { name: "Udostępnij rodzinie" })).not.toBeChecked();

    // The shared note keeps B's save.
    await expect(ben.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(textEditor(ben)).toContainText(benText);
    await expect(textEditor(ben)).not.toContainText(annaText);

    await openLive(ben, "/notes");
    await expect(
      ben.getByRole("list", { name: "Notatki" }).getByRole("link", { name: title }),
    ).toBeVisible();
    await expect(ben.getByRole("link", { name: annaTitle })).toHaveCount(0);
    await ben.goto(`/notes/${newNoteId}`);
    // The app's queries try a failed read three more times, a second, two and four apart.
    await expect(ben.getByText("Nie ma takiej notatki albo nie jest Ci udostępniona.")).toBeVisible(
      { timeout: 15_000 },
    );
  });
});

test("a checklist's items are saved one by one, live to the other member, and never clash with the text", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  const benName = await displayNameOf(ben);
  const title = unique("Zakupy na niedzielę");
  const noteId = await makeNote(anna, title, unique("Obiad dla sześciu osób"));
  await shareNote(anna, noteId);

  await test.step("A starts a checklist and adds items, and B sees them", async () => {
    await openLive(anna, `/notes/${noteId}`);
    await openLive(ben, `/notes/${noteId}`);
    await expect(checklist(anna)).toHaveCount(0);
    await anna.getByRole("button", { name: "Dodaj listę kontrolną" }).click();
    await expect(anna.getByRole("heading", { level: 3, name: "Lista kontrolna" })).toBeVisible();
    const newItem = anna.getByRole("textbox", { name: "Dodaj punkt" });
    await expect(newItem).toBeFocused();
    for (const item of ["Mleko", "Chleb", "Masło"]) {
      await newItem.fill(item);
      await newItem.press("Enter");
      await expect(checklistRow(anna, item)).toBeVisible();
    }
    await expect.poll(() => itemTexts(ben)).toEqual(["Mleko", "Chleb", "Masło"]);
    await expectTouchFriendly(anna);
  });

  await test.step("B ticks an item while A has text not saved: it shows live, with no conflict", async () => {
    const annaText = unique("Deser: sernik");
    await appendText(anna, annaText);

    // Not check(): the box shows the tick once the server has it, not as it is clicked.
    await ben.getByRole("checkbox", { name: "Mleko", exact: true }).click();
    await expect(ben.getByRole("checkbox", { name: "Mleko", exact: true })).toBeChecked();

    const annaMilk = anna.getByRole("checkbox", { name: "Mleko", exact: true });
    await expect(annaMilk).toBeChecked();
    await expect(annaMilk).toHaveAccessibleDescription(`Odhaczył(a) ${benName}`);
    await expect(textEditor(anna)).toContainText(annaText);
    await expect(conflictPanel(anna)).toHaveCount(0);

    await saveNote(anna);
    await expect(anna.getByRole("status").getByText("Zapisano")).toBeVisible();
    await expect(conflictPanel(anna)).toHaveCount(0);
    await expect(textEditor(ben)).toContainText(annaText);
  });

  await test.step("B adds, indents, moves and deletes items, and each shows live to A", async () => {
    const newItem = ben.getByRole("textbox", { name: "Dodaj punkt" });
    await newItem.fill("Jajka");
    await newItem.press("Enter");
    await expect.poll(() => itemTexts(anna)).toEqual(["Mleko", "Chleb", "Masło", "Jajka"]);

    // Enter in an item opens a new one under it.
    await checklist(ben).getByRole("textbox", { name: "Treść punktu" }).nth(1).press("Enter");
    const under = checklist(ben).getByRole("textbox", { name: "Dodaj punkt" });
    await expect(under).toBeFocused();
    await under.fill("Drożdże");
    await under.press("Enter");
    await expect
      .poll(() => itemTexts(anna))
      .toEqual(["Mleko", "Chleb", "Drożdże", "Masło", "Jajka"]);
    await checklist(ben).getByRole("textbox", { name: "Dodaj punkt" }).press("Escape");

    await itemAction(ben, "Drożdże", "Zwiększ wcięcie");
    await expect(checklistRow(anna, "Drożdże")).toHaveClass(/\bpl-8\b/);
    await expect(checklistRow(anna, "Chleb")).not.toHaveClass(/\bpl-8\b/);
    await itemAction(ben, "Drożdże", "Zmniejsz wcięcie");
    await expect(checklistRow(anna, "Drożdże")).not.toHaveClass(/\bpl-8\b/);

    await itemAction(ben, "Jajka", "Przenieś wyżej");
    await expect
      .poll(() => itemTexts(anna))
      .toEqual(["Mleko", "Chleb", "Drożdże", "Jajka", "Masło"]);
    await itemAction(ben, "Mleko", "Przenieś niżej");
    await expect
      .poll(() => itemTexts(anna))
      .toEqual(["Chleb", "Mleko", "Drożdże", "Jajka", "Masło"]);

    await itemAction(ben, "Masło", "Usuń");
    await expect.poll(() => itemTexts(anna)).toEqual(["Chleb", "Mleko", "Drożdże", "Jajka"]);
    await expect(anna.getByRole("checkbox", { name: "Masło", exact: true })).toHaveCount(0);
    // The tick stayed with its item through the moves.
    await expect(anna.getByRole("checkbox", { name: "Mleko", exact: true })).toBeChecked();
    await expectTouchFriendly(ben);
  });
});
