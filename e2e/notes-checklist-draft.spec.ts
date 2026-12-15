import type { Page, Request } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders, ORIGIN } from "./support/instance.ts";
import { openLive, unique } from "./support/shopping-list.ts";

/** The draft's items, a list named by its heading. */
function draftItems(page: Page) {
  return page.getByRole("list", { name: "Punkty" });
}

/** The saved note's checklist. */
function checklist(page: Page) {
  return page.getByRole("list", { name: "Lista kontrolna" });
}

/** The titles of the notes the page's member sees, through the API. */
async function noteTitles(page: Page): Promise<string[]> {
  const response = await page.request.get("/api/v1/notes/notes", { headers: apiHeaders });
  expect(response.status(), "listing the notes").toBe(200);
  const listed: unknown = await response.json();
  if (typeof listed !== "object" || listed === null || !("notes" in listed)) return [];
  if (!Array.isArray(listed.notes)) return [];
  return listed.notes.map((note: unknown) =>
    typeof note === "object" && note !== null && "title" in note ? String(note.title) : "",
  );
}

/** Records every request that makes a note, from now on. */
function noteCreations(page: Page): Request[] {
  const made: Request[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/v1/notes/notes") {
      made.push(request);
    }
  });
  return made;
}

/** Opens a new checklist's draft from the notes screen. */
async function openDraft(page: Page): Promise<void> {
  await openLive(page, "/notes");
  await page.getByRole("link", { name: "Nowa lista kontrolna" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Nowa lista kontrolna" })).toBeVisible();
  await expect(draftItems(page).getByRole("textbox", { name: "Treść punktu" })).toBeFocused();
}

test("a new checklist cancelled makes nothing, and leaving it with something in it asks first", async ({
  browser,
}) => {
  const [anna] = await signedInFamily(browser, [{ role: "parent" }]);
  const made = noteCreations(anna);
  const title = unique("Lista na wyjazd");

  await test.step("Opening and cancelling an empty draft makes nothing and doesn't ask", async () => {
    await openDraft(anna);
    await anna.getByRole("button", { name: "Anuluj" }).click();
    await expect(anna).toHaveURL(`${ORIGIN}/notes`);
  });

  await test.step("Cancelling a draft with something in it asks, then discards it", async () => {
    await openDraft(anna);
    await anna.getByLabel(/^Tytuł/).fill(title);
    await draftItems(anna).getByRole("textbox", { name: "Treść punktu" }).fill("Namiot");
    await anna.getByRole("button", { name: "Anuluj" }).click();
    await expect(anna.getByRole("heading", { name: "Porzucić ten szkic?" })).toBeVisible();
    await expect(anna.getByRole("button", { name: "Edytuj dalej" })).toBeFocused();

    await anna.getByRole("button", { name: "Edytuj dalej" }).click();
    await expect(anna.getByLabel(/^Tytuł/)).toHaveValue(title);

    await anna.getByRole("button", { name: "Anuluj" }).click();
    await anna.getByRole("button", { name: "Porzuć szkic" }).click();
    await expect(anna).toHaveURL(`${ORIGIN}/notes`);
  });

  await test.step("No note was made", async () => {
    expect(made).toHaveLength(0);
    expect(await noteTitles(anna)).not.toContain(title);
    expect(await noteTitles(anna)).not.toContain("Lista kontrolna");
  });
});

test("a new checklist saved makes one note with its items and indents, which a reload keeps", async ({
  browser,
}) => {
  const [anna] = await signedInFamily(browser, [{ role: "parent" }]);
  const made = noteCreations(anna);
  const title = unique("Zakupy");

  await test.step("A writes the draft with the checklist's keys", async () => {
    await openDraft(anna);
    await anna.getByLabel(/^Tytuł/).fill(title);
    const items = draftItems(anna).getByRole("textbox", { name: "Treść punktu" });
    await items.nth(0).fill("Owoce");
    await items.nth(0).press("Enter");
    await expect(items.nth(1)).toBeFocused();
    await items.nth(1).fill("Jabłka");
    await items.nth(1).press("Tab");
    await items.nth(1).press("Enter");
    await items.nth(2).fill("Chleb");
    await items.nth(2).press("Shift+Tab");
    await items.nth(2).press("Enter");
    // An empty item left at the end is dropped on Save.
    await expect(items).toHaveCount(4);
  });

  await test.step("Save makes the note in one request and opens it", async () => {
    await anna.getByRole("button", { name: "Zapisz listę" }).click();
    await expect(anna.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(anna).toHaveURL(new RegExp(`^${ORIGIN}/notes/[^/?]+$`));
    expect(made).toHaveLength(1);
    expect(made[0]?.postDataJSON()).toEqual({
      title,
      text: "",
      checklist: [
        { text: "Owoce", indent: 0 },
        { text: "Jabłka", indent: 1 },
        { text: "Chleb", indent: 0 },
      ],
    });
  });

  await test.step("After a reload the items are there, in their order and indents", async () => {
    await anna.reload();
    const saved = checklist(anna);
    await expect(saved.getByRole("checkbox", { name: "Jabłka", exact: true })).toBeVisible();
    await expect(saved.getByRole("textbox", { name: "Treść punktu" })).toHaveCount(3);
    const texts = await saved
      .getByRole("textbox", { name: "Treść punktu" })
      .evaluateAll((inputs) =>
        inputs.map((input) => (input instanceof HTMLInputElement ? input.value : "")),
      );
    expect(texts).toEqual(["Owoce", "Jabłka", "Chleb"]);
    const indented = saved
      .getByRole("listitem")
      .filter({ has: anna.getByRole("checkbox", { name: "Jabłka", exact: true }) });
    await expect(indented).toHaveClass(/\bpl-8\b/);
  });
});
