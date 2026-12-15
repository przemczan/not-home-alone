import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";

/** The notes on a member's notes screen, a list named by the screen's heading. */
function notesList(page: Page) {
  return page.getByRole("list", { name: "Notatki" });
}

/** A note's card on the notes screen, a link whose name starts with the note's title. */
function noteLink(page: Page, title: string) {
  return page.getByRole("link", { name: title });
}

test("a note is private until shared, then another member edits it live, until it is private again and deleted", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const benName = await displayNameOf(ben);
  // B keeps the notes screen open on one tab and opens the note on another.
  const benNote = await ben.context().newPage();
  const title = unique("Plan wakacji");
  const text = unique("Spakować namiot");
  const addition = unique("Kupić mapę");
  let noteId = "";

  try {
    await openLive(anna, "/notes");
    await openLive(ben, "/notes");
    await expect(ben.getByRole("heading", { level: 1, name: "Notatki" })).toBeVisible();

    await test.step("A writes a note, which is private", async () => {
      // The empty list offers "Nowa notatka" too; the header's comes first.
      await anna.getByRole("link", { name: "Nowa notatka" }).first().click();
      await expect(anna.getByRole("heading", { level: 1, name: "Nowa notatka" })).toBeVisible();
      await anna.getByLabel(/^Tytuł/).fill(title);
      await anna.getByRole("textbox", { name: "Treść" }).click();
      await anna.keyboard.type(text);
      await expectTouchFriendly(anna);
      await anna.getByRole("button", { name: "Zapisz notatkę" }).click();

      await expect(anna.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(anna).toHaveURL(new RegExp(`^${ORIGIN}/notes/[^/]+$`));
      noteId = new URL(anna.url()).pathname.split("/").at(-1) ?? "";
      await expect(anna.getByRole("textbox", { name: "Treść" })).toContainText(text);
      await expect(anna.getByRole("switch", { name: "Udostępnij rodzinie" })).not.toBeChecked();
      await expect(anna.getByText("Tylko Ty widzisz tę notatkę.")).toBeVisible();
    });

    await test.step("B neither sees it on the list nor opens it by its address", async () => {
      await expect(noteLink(ben, title)).toHaveCount(0);
      await benNote.goto(`/notes/${noteId}`);
      // The app's queries try a failed read three more times, a second, two and four apart.
      await expect(
        benNote.getByText("Nie ma takiej notatki albo nie jest Ci udostępniona."),
      ).toBeVisible({ timeout: 15_000 });
    });

    await test.step("A shares it, and it shows on B's list without a reload", async () => {
      await anna.getByRole("switch", { name: "Udostępnij rodzinie" }).click();
      await expect(anna.getByRole("switch", { name: "Udostępnij rodzinie" })).toBeChecked();
      await expect(anna.getByText("Cała rodzina widzi tę notatkę.")).toBeVisible();
      await expect(notesList(ben).getByRole("link", { name: title })).toBeVisible();
      await expectTouchFriendly(ben);
    });

    await test.step("B opens it, edits and saves, and A's open note shows B's change", async () => {
      await openLive(benNote, `/notes/${noteId}`);
      await expect(benNote.getByRole("heading", { level: 1, name: title })).toBeVisible();
      // Only its owner shares it or makes it private.
      await expect(benNote.getByRole("switch", { name: "Udostępnij rodzinie" })).toHaveCount(0);
      const editor = benNote.getByRole("textbox", { name: "Treść" });
      await expect(editor).toContainText(text);
      await editor.click();
      await benNote.keyboard.press("ControlOrMeta+End");
      await benNote.keyboard.press("Enter");
      await benNote.keyboard.type(addition);
      await benNote.getByRole("button", { name: "Zapisz zmiany", exact: true }).click();
      await expect(benNote.getByRole("status").getByText("Zapisano")).toBeVisible();

      await expect(anna.getByRole("textbox", { name: "Treść" })).toContainText(addition);
      // The header's "Saved by B, <when>", not the banner's "Saved by B" (e2e/notes-editing.spec.ts).
      await expect(anna.getByText(`Zapisał(a) ${benName}, `)).toBeVisible();
    });

    await test.step("A makes it private: B's open note says so, and it leaves B's list", async () => {
      await anna.getByRole("switch", { name: "Udostępnij rodzinie" }).click();
      await expect(anna.getByRole("switch", { name: "Udostępnij rodzinie" })).not.toBeChecked();
      await expect(
        benNote.getByRole("heading", { name: "Ta notatka nie jest już udostępniona." }),
      ).toBeVisible();
      await expect(benNote.getByRole("textbox", { name: "Treść" })).toHaveCount(0);
      await expect(noteLink(ben, title)).toHaveCount(0);
      // Its owner still has it open, as it was.
      await expect(anna.getByRole("textbox", { name: "Treść" })).toContainText(addition);
    });

    await test.step("A deletes it once they confirm, and lands on the notes without it", async () => {
      await anna.getByRole("button", { name: "Działania na notatce" }).click();
      await anna.getByRole("menuitem", { name: "Usuń notatkę" }).click();
      const dialog = anna.getByRole("dialog", { name: `Usunąć notatkę ${title}?` });
      await expect(dialog).toBeVisible();
      await expectTouchFriendly(anna);
      await dialog.getByRole("button", { name: "Usuń notatkę" }).click();
      await expect(anna).toHaveURL(`${ORIGIN}/notes`);
      await expect(anna.getByRole("heading", { level: 1, name: "Notatki" })).toBeVisible();
      await expect(noteLink(anna, title)).toHaveCount(0);
    });
  } finally {
    await ben.context().close();
    await anna.context().close();
  }
});
