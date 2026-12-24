import { join } from "node:path";
import type { Page } from "@playwright/test";
import { addDays } from "./support/calendar.ts";
import { makeDocument } from "./support/documents.ts";
import { signedInFamily } from "./support/family.ts";
import { pdfFile, photoFile } from "./support/files.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";
import { familyToday, useEnglish } from "./support/tasks.ts";
import { expect, test } from "./support/test.ts";

/** Saves the screen for review: .office/screenshots/<project>/documents-<name>.png. */
async function saveScreenshot(page: Page, name: string): Promise<void> {
  // Once a dialog or toast has finished opening.
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  await page.screenshot({
    path: join(".office", "screenshots", test.info().project.name, `documents-${name}.png`),
  });
}

test("a document is added with its files, shared, renewed and hidden again, and the other member follows live", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  await useEnglish(anna);
  await useEnglish(ben);
  const benName = await displayNameOf(ben);
  const today = await familyToday(anna);
  const title = unique("Car inspection");
  await makeDocument(anna, { title: unique("Home policy"), category: "insurance" });
  await makeDocument(anna, {
    title: unique("Boiler service"),
    category: "home",
    expiresOn: addDays(today, -3),
  });

  await test.step("Anna adds it with a photo and a PDF; a text file is refused by name", async () => {
    await openLive(anna, "/documents");
    await anna.getByRole("link", { name: "New document" }).click();
    const form = anna.getByRole("dialog", { name: "New document" });
    await form.getByRole("textbox", { name: "Title" }).fill(title);
    await form
      .getByLabel("Choose files to add")
      .setInputFiles([
        await photoFile("sticker.jpg"),
        pdfFile("report.pdf"),
        { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("text") },
      ]);
    await expect(form.getByRole("listitem").filter({ hasText: "notes.txt" })).toContainText(
      "isn’t a photo or PDF",
    );
    await form.getByLabel(/^Expires/).fill(addDays(today, 10));
    await form.getByRole("textbox", { name: /^Note/ }).fill("Garage on Long Street");
    await saveScreenshot(anna, "form");
    await form.getByRole("button", { name: "Add the document" }).click();
    await expect(anna.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await saveScreenshot(anna, "added");
  });

  await test.step("Ben sees it once Anna shares it with him", async () => {
    await openLive(ben, "/documents");
    await expect(ben.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();
    await expect(ben.getByRole("link", { name: title })).toHaveCount(0);

    await anna.getByRole("button", { name: "Share", exact: true }).click();
    const sharing = anna.getByRole("dialog", { name: "Who sees it" });
    await sharing.getByRole("radio", { name: /^Chosen members/ }).click();
    await sharing.getByRole("checkbox", { name: benName }).click();
    await saveScreenshot(anna, "sharing");
    await sharing.getByRole("button", { name: "Share with 1 person" }).click();
    await expect(sharing).toBeHidden();

    await ben.getByRole("link", { name: title }).click();
    await expect(ben.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await ben.getByRole("button", { name: "Open sticker.jpg" }).click();
    const viewer = ben.getByRole("dialog", { name: "sticker.jpg" });
    await expect(viewer.getByRole("img", { name: "sticker.jpg" })).toBeVisible();
    await saveScreenshot(ben, "viewer");
    await ben.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
  });

  await test.step("Anna's reminders, and the list and Today with it", async () => {
    await anna.getByRole("button", { name: "Change the reminders" }).click();
    const reminders = anna.getByRole("dialog", { name: "Reminders" });
    await reminders.getByRole("checkbox", { name: benName }).click();
    await saveScreenshot(anna, "reminders");
    await reminders.getByRole("button", { name: "Save reminders" }).click();
    await expect(reminders).toBeHidden();
    await expect(anna.getByText(`Reminds you and ${benName} at 08:00`)).toBeVisible();

    const watcher = await anna.context().newPage();
    await watcher.goto("/documents");
    await expect(
      watcher.getByRole("list", { name: "Expiring soon" }).getByRole("link", { name: title }),
    ).toContainText("Expires in 10 days");
    await saveScreenshot(watcher, "list");
    await watcher.goto("/");
    const card = watcher.getByRole("list", { name: "Documents that expire soon" });
    await expect(card.getByRole("link", { name: title })).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await saveScreenshot(watcher, "today");
    await watcher.close();
  });

  await test.step("both edit it, and Ben's save names Anna before it goes over hers", async () => {
    const annaName = await displayNameOf(anna);
    await ben.getByRole("button", { name: "Edit" }).click();
    const bensForm = ben.getByRole("dialog", { name: `Edit ${title}` });
    await bensForm.getByRole("textbox", { name: /^Note/ }).fill("Ben's garage");

    await anna.getByRole("button", { name: "Edit" }).click();
    const annasForm = anna.getByRole("dialog", { name: `Edit ${title}` });
    await annasForm.getByRole("textbox", { name: /^Note/ }).fill("Anna's garage");
    await annasForm.getByRole("button", { name: "Save" }).click();
    await expect(annasForm).toBeHidden();

    await bensForm.getByRole("button", { name: "Save" }).click();
    const conflict = ben.getByRole("dialog", { name: `${annaName} changed this document too` });
    await expect(conflict.getByText("Anna's garage")).toBeVisible();
    await saveScreenshot(ben, "conflict");
    await conflict.getByRole("button", { name: "Save mine over it" }).click();
    await expect(anna.getByText("Ben's garage")).toBeVisible();
  });

  await test.step("Anna renews it, and the old files stay as an earlier version", async () => {
    await anna.getByRole("button", { name: "Renew", exact: true }).click();
    const renewal = anna.getByRole("dialog", { name: `Renew ${title}` });
    await renewal.getByRole("button", { name: "1 year" }).click();
    await renewal.getByLabel("Choose files to add").setInputFiles(pdfFile("new-report.pdf"));
    await saveScreenshot(anna, "renew");
    await renewal.getByRole("button", { name: "Renew", exact: true }).click();
    await expect(renewal).toBeHidden();
    await expect(anna.getByRole("button", { name: "Open sticker.jpg" })).toHaveCount(0);
    await anna.getByText("Earlier versions").scrollIntoViewIfNeeded();
    await saveScreenshot(anna, "renewed");
  });

  await test.step("Ben's page says so once it is private again", async () => {
    await anna.getByRole("button", { name: "Change who sees it" }).click();
    const sharing = anna.getByRole("dialog", { name: "Who sees it" });
    await sharing.getByRole("radio", { name: /^Private/ }).click();
    await expect(sharing.getByText(/lose sight of it/)).toContainText(benName);
    await sharing.getByRole("button", { name: "Make it private" }).click();
    await expect(ben.getByText("This document is no longer shared with you")).toBeVisible();
    await saveScreenshot(ben, "gone");
  });

  await test.step("Anna deletes it", async () => {
    await anna.getByRole("main").getByRole("button", { name: "More" }).click();
    await anna.getByRole("menuitem", { name: "Delete" }).click();
    await saveScreenshot(anna, "delete");
    await anna.getByRole("button", { name: "Delete the document" }).click();
    await expect(anna).toHaveURL(/\/documents$/);
    await expect(anna.getByRole("link", { name: title })).toHaveCount(0);
  });
});
