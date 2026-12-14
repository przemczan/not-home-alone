import { expect, type Locator, type Page } from "@playwright/test";
import { apiHeaders } from "./instance.ts";

/** Makes a private note through the API, as the page's member; answers its id. */
export async function makeNote(page: Page, title: string, text: string): Promise<string> {
  const response = await page.request.post("/api/v1/notes/notes", {
    headers: apiHeaders,
    data: { title, text },
  });
  expect(response.status(), "making a note").toBe(201);
  const note: unknown = await response.json();
  if (typeof note === "object" && note !== null && "id" in note && typeof note.id === "string") {
    return note.id;
  }
  throw new Error("The note made has no id");
}

/** Shares the page's member's own note with the family through the API. */
export async function shareNote(page: Page, noteId: string): Promise<void> {
  const response = await page.request.put(`/api/v1/notes/notes/${noteId}/shared`, {
    headers: apiHeaders,
  });
  expect(response.status(), "sharing a note").toBe(200);
}

/**
 * A note's card on the notes screen: the box around the link whose name starts with the note's
 * title, which holds its actions menu and carries its colour's tint.
 */
export function noteCard(page: Page, title: string): Locator {
  return page.getByRole("link", { name: title }).locator("xpath=..");
}
