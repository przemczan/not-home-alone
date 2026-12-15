import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { makeNote, shareNote } from "./support/notes.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";

/** The note's text, a Tiptap editor; exact, as each checklist item's text is "Treść punktu". */
function textEditor(page: Page) {
  return page.getByRole("textbox", { name: "Treść", exact: true });
}

/** The banner naming the member whose save of the open note reached this screen. */
function savedByBanner(page: Page, name: string) {
  return page.getByRole("status").getByText(`Zapisał(a) ${name}`, { exact: true });
}

/** The note's History link: a button with its name from 768px, an icon button below. */
function historyLink(page: Page) {
  return page.getByRole("link", { name: "Historia", exact: true });
}

/** The history page's list of versions. */
function versionList(page: Page) {
  return page.getByRole("list", { name: "Wersje" });
}

/** A version's entry in the history's list, a link named by its number first. */
function versionEntry(page: Page, number: number) {
  return versionList(page)
    .getByRole("listitem")
    .getByRole("link", { name: new RegExp(`^Wersja ${String(number)}(?!\\d)`) });
}

/**
 * Back from a version to the note. On a phone a version is a page of its own under the list,
 * whose back link leads to the note; from 1024px it shows beside the list.
 */
async function backToNote(page: Page, title: string): Promise<void> {
  const toNote = page.getByRole("link", { name: title, exact: true });
  if (!(await toNote.isVisible())) await historyLink(page).click();
  await toNote.click();
}

/** A string's characters, each matched as itself in a regular expression. */
function escaped(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("a Parent restores an earlier version of a shared note, and the other's open note shows it, until it is private", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  const annaName = await displayNameOf(anna);
  const benName = await displayNameOf(ben);
  const title = unique("Lista na wyjazd");
  const annaText = unique("Spakować śpiwory");
  const benText = unique("Kupić baterie do latarki");
  const noteId = await makeNote(anna, title, annaText);

  await test.step("A shares the note, and B saves new text over it", async () => {
    await shareNote(anna, noteId);
    await openLive(ben, `/notes/${noteId}`);
    await expect(textEditor(ben)).toContainText(annaText);
    await textEditor(ben).click();
    await ben.keyboard.press("ControlOrMeta+End");
    await ben.keyboard.press("Enter");
    await ben.keyboard.type(benText);
    await ben.getByRole("button", { name: "Zapisz zmiany", exact: true }).click();
    await expect(ben.getByRole("status").getByText("Zapisano")).toBeVisible();
  });

  await test.step("A opens the history: B's save is the current version, under B's name", async () => {
    await openLive(anna, `/notes/${noteId}`);
    await expect(textEditor(anna)).toContainText(benText);
    await historyLink(anna).click();
    await expect(anna.getByRole("heading", { level: 1, name: "Historia" })).toBeVisible();

    const benVersion = versionEntry(anna, 2);
    await expect(benVersion).toHaveAccessibleName(
      new RegExp(
        `^Wersja 2\\s*Bieżąca\\s*${escaped(title)}\\s*Zapisał\\(a\\) ${escaped(benName)}, `,
      ),
    );
    const annaVersion = versionEntry(anna, 1);
    await expect(annaVersion).toHaveAccessibleName(
      new RegExp(`^Wersja 1\\s*${escaped(title)}\\s*Zapisał\\(a\\) ${escaped(annaName)}, `),
    );
    await expect(versionList(anna).getByRole("listitem")).toHaveCount(2);
    await expectTouchFriendly(anna);
  });

  await test.step("A reads their own earlier version and restores it", async () => {
    await versionEntry(anna, 1).click();
    await expect(anna).toHaveURL(new RegExp(`/notes/${noteId}/history/[^/]+$`));
    await expect(anna.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(anna.getByText(annaText)).toBeVisible();
    await expect(anna.getByText(benText)).toHaveCount(0);

    await anna.getByRole("button", { name: "Przywróć tę wersję" }).click();
    const confirm = anna.getByRole("dialog", { name: "Przywrócić tę wersję?" });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole("button", { name: "Anuluj" })).toBeVisible();
    await confirm.getByRole("button", { name: "Przywróć", exact: true }).click();

    await expect(anna.getByText("Przywrócono wersję", { exact: true })).toBeVisible();
    await expect(confirm).toBeHidden();
    // The note opens once restored.
    await expect(anna).toHaveURL(new RegExp(`/notes/${noteId}$`));
    await expect(textEditor(anna)).toContainText(annaText);
    await expect(textEditor(anna)).not.toContainText(benText);
  });

  await test.step("the history lists the restore as the current version", async () => {
    await historyLink(anna).click();
    await expect(versionEntry(anna, 3)).toHaveAccessibleName(
      new RegExp(
        `^Wersja 3\\s*Bieżąca\\s*${escaped(title)}\\s*Przywrócono wersję 1\\s*Zapisał\\(a\\) ${escaped(annaName)}, `,
      ),
    );
    await expect(versionList(anna).getByRole("listitem")).toHaveCount(3);
    // The current version restores nothing.
    await versionEntry(anna, 3).click();
    await expect(anna.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(anna.getByText("Tak notatka wygląda teraz.")).toBeVisible();
    await expect(anna.getByRole("button", { name: "Przywróć tę wersję" })).toHaveCount(0);
    await backToNote(anna, title);
    await expect(textEditor(anna)).toContainText(annaText);
  });

  await test.step("B's open note shows the restored text and who restored it", async () => {
    await expect(savedByBanner(ben, annaName)).toBeVisible();
    await expect(textEditor(ben)).toContainText(annaText);
    await expect(textEditor(ben)).not.toContainText(benText);
  });

  await test.step("A makes the note private, and B no longer reads its history", async () => {
    await anna.getByRole("switch", { name: "Udostępnij rodzinie" }).click();
    await expect(anna.getByRole("switch", { name: "Udostępnij rodzinie" })).not.toBeChecked();
    await expect(
      ben.getByRole("heading", { name: "Ta notatka nie jest już udostępniona." }),
    ).toBeVisible();
    await expect(historyLink(ben)).toHaveCount(0);

    const versions = await ben.request.get(`/api/v1/notes/notes/${noteId}/versions`, {
      headers: apiHeaders,
    });
    expect(versions.status(), "reading the history of a note made private").toBe(404);
  });
});
