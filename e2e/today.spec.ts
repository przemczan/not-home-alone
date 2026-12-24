import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { openDirectMessage, postMessageThroughApi } from "./support/chat.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders } from "./support/instance.ts";
import { memberIdOf } from "./support/notifications.ts";
import { addItem, displayNameOf, makeList, openLive, unique } from "./support/shopping-list.ts";
import { familyToday, useEnglish } from "./support/tasks.ts";

/** A module's card on Today, by its heading, in the list of cards. */
function todayCard(page: Page, title: string): Locator {
  return page
    .getByRole("list", { name: "Today in your modules" })
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 2, name: title }) });
}

/** The id in an answer the API made something with. */
async function idOf(answer: { json: () => Promise<unknown> }, what: string): Promise<string> {
  const body: unknown = await answer.json();
  if (typeof body === "object" && body !== null && "id" in body && typeof body.id === "string") {
    return body.id;
  }
  throw new Error(`The ${what} made has no id`);
}

/** Makes a task due on a day for Anyone through the API, as the page's member; answers its id. */
async function makeTaskDue(page: Page, title: string, dueDate: string): Promise<string> {
  // High priority puts it first among the day's tasks every test of the family shares.
  const response = await page.request.post("/api/v1/tasks", {
    headers: apiHeaders,
    data: { title, dueDate, priority: "high" },
  });
  expect(response.status(), "making a task").toBe(201);
  return idOf(response, "task");
}

/** Makes an all-day event on a day through the API, as the page's member. */
async function makeAllDayEvent(
  page: Page,
  title: string,
  day: string,
  { private: isPrivate = false }: { readonly private?: boolean } = {},
): Promise<void> {
  const response = await page.request.post("/api/v1/calendar/events", {
    headers: apiHeaders,
    data: { title, allDay: true, start: day, end: day, private: isPrivate },
  });
  expect(response.status(), "making an event").toBe(201);
}

test("Today's cards follow what another member does, live, and a row opens its item", async ({
  browser,
}) => {
  // Ben, the admin, makes things; Anna watches her Today.
  const [ben, anna] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "parent" },
  ]);
  await useEnglish(anna);
  const today = await familyToday(anna);
  const annaId = await memberIdOf(anna);
  const benName = await displayNameOf(ben);

  // Every test shares the family, whose lists fill the card's few rows: Anna pins Ben's list, so
  // it comes first on hers.
  const listName = unique("Weekend");
  const listId = await makeList(ben, listName);
  await addItem(ben, listId, unique("Milk"));
  const pinned = await anna.request.put(`/api/v1/shopping-list/lists/${listId}/pinned`, {
    headers: apiHeaders,
  });
  expect(pinned.ok(), "pinning the list").toBe(true);
  const conversationId = await openDirectMessage(ben, annaId);

  await openLive(anna, "/");
  const cards = anna.getByRole("list", { name: "Today in your modules" });
  // In the navigation's order: Shopping list, Calendar, Chat, Tasks, Location, Documents.
  await expect(cards.getByRole("heading", { level: 2 })).toHaveText([
    "To buy",
    "Today's events",
    "Unread messages",
    "Your tasks today",
    "Who is where",
    "Expiring soon",
  ]);
  // The modules without a card keep their link cards.
  const linkCards = anna.getByRole("list", { name: "Your modules", exact: true });
  await expect(linkCards.getByRole("link", { name: "Rewards" })).toBeVisible();
  await expect(linkCards.getByRole("link", { name: "Notes" })).toBeVisible();

  const calendarCard = todayCard(anna, "Today's events");
  const tasksCard = todayCard(anna, "Your tasks today");
  const shoppingCard = todayCard(anna, "To buy");
  const chatCard = todayCard(anna, "Unread messages");

  const taskTitle = unique("Water the plants");
  let taskId = "";
  await test.step("a task due today for Anyone shows on the Tasks card", async () => {
    taskId = await makeTaskDue(ben, taskTitle, today);
    await expect(tasksCard.getByRole("link", { name: taskTitle })).toContainText("Anyone");
  });

  await test.step("a shared event today shows on the Calendar card, a private one never", async () => {
    const privateTitle = unique("Dentist");
    const sharedTitle = unique("Family dinner");
    await makeAllDayEvent(ben, privateTitle, today, { private: true });
    await makeAllDayEvent(ben, sharedTitle, today);
    await expect(calendarCard.getByRole("link", { name: sharedTitle })).toBeVisible();
    await expect(calendarCard.getByText(privateTitle)).toHaveCount(0);
  });

  await test.step("an item added to a list raises the count on the Shopping list card", async () => {
    const row = shoppingCard.getByRole("link", { name: listName });
    await expect(row).toContainText(`1 item on ${listName}`);
    await addItem(ben, listId, unique("Bread"));
    await expect(row).toContainText(`2 items on ${listName}`);
  });

  await test.step("a message to Anna shows as unread on the Chat card", async () => {
    const text = unique("Are you home tonight?");
    await postMessageThroughApi(ben, conversationId, text);
    const row = chatCard.getByRole("link", { name: benName });
    await expect(row).toContainText(text);
    await expect(row).toContainText("1 unread");
  });

  await test.step("a row opens its item's page", async () => {
    await tasksCard.getByRole("link", { name: taskTitle }).click();
    await expect(anna).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await expect(anna.getByRole("heading", { level: 1, name: taskTitle })).toBeVisible();
    await anna.goBack();
    await expect(tasksCard.getByRole("link", { name: taskTitle })).toBeVisible();
  });

  // Switching Tasks off for the whole instance would take it from every test running beside this
  // one, so the admin sets Anna's own permission on it to none, which hides it from her alone and
  // reaches her open Today the same way: a live event that makes it read the modules again.
  await test.step("Tasks set to none for Anna takes its card from her open Today", async () => {
    const response = await ben.request.put(`/api/v1/members/${annaId}/permissions`, {
      headers: apiHeaders,
      data: { permissions: { tasks: "none" } },
    });
    expect(response.status(), "setting Anna's permission on tasks").toBe(200);
    await expect(tasksCard).toHaveCount(0);
    await expect(cards.getByRole("heading", { level: 2 })).toHaveText([
      "To buy",
      "Today's events",
      "Unread messages",
      "Who is where",
      "Expiring soon",
    ]);
  });
});
