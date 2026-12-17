import { expect, test } from "./support/test.ts";
import { GENERAL, conversationHeading, generalId, postLinkThroughApi } from "./support/chat.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders, ORIGIN } from "./support/instance.ts";
import { makeNote, shareNote } from "./support/notes.ts";
import { openLive, unique } from "./support/shopping-list.ts";

// Switching notes off switches them off for every test on the instance, so this file runs in a
// project of its own, after the others (the `chat-links` project in playwright.config.ts).

test("a link to a shared note shows in the conversation, opens the note, and says so once notes are switched off", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "parent" },
  ]);
  try {
    const bensTitle = unique("Przepis na pierogi");
    const annasTitle = unique("Lista na wyjazd");
    const bensNote = await makeNote(ben, bensTitle, "Mąka, woda, ser.");
    await shareNote(ben, bensNote);
    const annasNote = await makeNote(anna, annasTitle, "Namiot, śpiwory.");
    // Only a shared note can be linked to: a private one resolves for no one.
    await shareNote(anna, annasNote);
    const conversationId = await generalId(ben);
    await postLinkThroughApi(ben, conversationId, { module: "notes", itemId: bensNote });
    await postLinkThroughApi(anna, conversationId, { module: "notes", itemId: annasNote });

    await openLive(anna, `/chat/${conversationId}`);
    await expect(conversationHeading(anna, GENERAL)).toBeVisible();
    const bensLink = anna.getByRole("link", { name: new RegExp(bensTitle) });
    await expect(bensLink).toBeVisible();
    await expect(bensLink).toContainText("Notatki");
    await expect(anna.getByRole("link", { name: new RegExp(annasTitle) })).toBeVisible();

    await test.step("the link opens the note", async () => {
      await bensLink.click();
      await expect(anna).toHaveURL(`${ORIGIN}/notes/${bensNote}`);
      await expect(anna.getByRole("heading", { level: 1, name: bensTitle })).toBeVisible();
    });

    await test.step("with notes switched off, the link says so and opens nothing", async () => {
      await openLive(anna, `/chat/${conversationId}`);
      await expect(bensLink).toBeVisible();
      const response = await anna.request.put("/api/v1/modules/notes/switch", {
        headers: apiHeaders,
        data: { on: false },
      });
      expect(response.status(), "switching notes off").toBe(200);
      await expect(bensLink).toHaveCount(0);
      await expect(anna.getByRole("link", { name: new RegExp(annasTitle) })).toHaveCount(0);
      await expect(anna.getByText("Moduł Notatki jest wyłączony")).toHaveCount(2);
    });
  } finally {
    const response = await anna.request.put("/api/v1/modules/notes/switch", {
      headers: apiHeaders,
      data: { on: true },
    });
    expect(response.status(), "switching notes back on").toBe(200);
  }
});
