import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import {
  GENERAL,
  conversationHeading,
  generalId,
  messageItem,
  openDirectMessage,
} from "./support/chat.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders, ORIGIN } from "./support/instance.ts";
import { memberIdOf } from "./support/notifications.ts";
import { displayNameOf, makeList, openLive, unique } from "./support/shopping-list.ts";

// Switching chat off switches it off for every test on the instance, so this file runs in a
// project of its own, after the others (the `send-to-chat` project in playwright.config.ts).

const SEND_TO_CHAT = "Wyślij na czat";

/** Makes a task through the API, as the page's member; answers its id. */
async function makeTaskThroughApi(page: Page, title: string): Promise<string> {
  const response = await page.request.post("/api/v1/tasks", {
    headers: apiHeaders,
    data: { title },
  });
  expect(response.status(), "making a task").toBe(201);
  const task: unknown = await response.json();
  if (typeof task === "object" && task !== null && "id" in task && typeof task.id === "string") {
    return task.id;
  }
  throw new Error("The task made has no id");
}

/** Switches chat on or off for the whole instance, through the API, as an admin. */
async function switchChat(admin: Page, on: boolean): Promise<void> {
  const response = await admin.request.put("/api/v1/modules/chat/switch", {
    headers: apiHeaders,
    data: { on },
  });
  expect(response.status(), `switching chat ${on ? "on" : "off"}`).toBe(200);
}

/** Opens Send to chat from the open ⋯ menu, and answers its dialog. */
async function openSendToChat(page: Page): Promise<Locator> {
  await page.getByRole("menuitem", { name: SEND_TO_CHAT }).click();
  const dialog = page.getByRole("dialog", { name: SEND_TO_CHAT });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("a list sent to General with a few words shows in the conversation, and its link opens the list", async ({
  browser,
}) => {
  const [anna] = await signedInFamily(browser, [{ role: "parent" }]);
  const listName = unique("Zakupy na weekend");
  const text = unique("Dopiszcie, czego brakuje");
  const listId = await makeList(anna, listName);
  const conversationId = await generalId(anna);

  await openLive(anna, `/shopping-list/${listId}`);
  await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  await anna.getByRole("button", { name: "Opcje listy" }).click();
  const dialog = await openSendToChat(anna);

  await test.step("General is chosen first, and Send posts the list with the text", async () => {
    await expect(dialog.getByText(listName)).toBeVisible();
    await expect(dialog.getByRole("radio", { name: GENERAL })).toBeChecked();
    await dialog.getByLabel("Wiadomość (opcjonalnie)").fill(text);
    await dialog.getByRole("button", { name: "Wyślij", exact: true }).click();
    await expect(dialog).toBeHidden();
    // The member stays on the list.
    await expect(anna).toHaveURL(`${ORIGIN}/shopping-list/${listId}`);
  });

  await test.step("the toast's Open chat opens General, with the message and its link", async () => {
    await expect(anna.getByText(`Wysłano: ${GENERAL}`)).toBeVisible();
    await anna.getByRole("button", { name: "Otwórz czat" }).click();
    await expect(anna).toHaveURL(`${ORIGIN}/chat/${conversationId}`);
    await expect(conversationHeading(anna, GENERAL)).toBeVisible();
    const message = messageItem(anna, text);
    await expect(message).toBeVisible();
    const link = message.getByRole("link", { name: new RegExp(listName) });
    await expect(link).toContainText("Lista zakupów");

    await link.click();
    await expect(anna).toHaveURL(`${ORIGIN}/shopping-list/${listId}`);
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  });
});

test("a task sent to a direct message reaches the other member with its link", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "parent" }]);
  const annaName = await displayNameOf(anna);
  const benName = await displayNameOf(ben);
  const title = unique("Wynieść śmieci");
  const taskId = await makeTaskThroughApi(anna, title);
  // The dialog lists only conversations already there, so the direct message is made first.
  const directId = await openDirectMessage(anna, await memberIdOf(ben));

  await openLive(anna, `/tasks/${taskId}`);
  await expect(anna.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await anna.getByRole("button", { name: "Więcej opcji zadania" }).click();
  const dialog = await openSendToChat(anna);

  await test.step("Ben is picked under People, and Send posts the task there", async () => {
    const people = dialog.getByRole("radiogroup", { name: "Osoby" });
    await expect(dialog.getByRole("radio", { name: GENERAL })).toBeChecked();
    await people.getByRole("radio", { name: benName }).check();
    await expect(people.getByRole("radio", { name: benName })).toBeChecked();
    await expect(dialog.getByRole("radio", { name: GENERAL })).not.toBeChecked();
    await dialog.getByRole("button", { name: "Wyślij", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(anna.getByText(`Wysłano: ${benName}`)).toBeVisible();
  });

  await test.step("Ben sees the link in the direct message, and it opens the task", async () => {
    await openLive(ben, `/chat/${directId}`);
    await expect(conversationHeading(ben, annaName)).toBeVisible();
    const link = ben.getByRole("link", { name: new RegExp(title) });
    await expect(link).toBeVisible();
    await expect(link).toContainText("Zadania");
    await link.click();
    await expect(ben).toHaveURL(`${ORIGIN}/tasks/${taskId}`);
    await expect(ben.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });
});

test("with chat switched off, Send to chat is gone from a list's menu", async ({ browser }) => {
  const [anna] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  try {
    const listName = unique("Apteka");
    const listId = await makeList(anna, listName);
    await openLive(anna, `/shopping-list/${listId}`);
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    const menuButton = anna.getByRole("button", { name: "Opcje listy" });

    await menuButton.click();
    await expect(anna.getByRole("menuitem", { name: SEND_TO_CHAT })).toBeVisible();
    await anna.keyboard.press("Escape");
    await expect(anna.getByRole("menu")).toBeHidden();

    await switchChat(anna, false);
    await openLive(anna, `/shopping-list/${listId}`);
    await expect(anna.getByRole("heading", { level: 1, name: listName })).toBeVisible();
    await menuButton.click();
    await expect(anna.getByRole("menuitem", { name: "Przypnij" })).toBeVisible();
    await expect(anna.getByRole("menuitem", { name: SEND_TO_CHAT })).toHaveCount(0);
  } finally {
    await switchChat(anna, true);
  }
});
