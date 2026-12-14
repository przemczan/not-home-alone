import { CALENDAR_MODULE_KEY, sessionSchema } from "@nothomealone/contracts";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { thirdOfNextMonth } from "./support/calendar.ts";
import { signedInFamily } from "./support/family.ts";
import { memberIdOf, storedReminders } from "./support/notifications.ts";
import { displayNameOf, unique } from "./support/shopping-list.ts";
import { useEnglish, wallClockMoment } from "./support/tasks.ts";

const MINUTE = 60_000;

/** The family's time zone, which a new timed event is in. */
async function familyTimeZone(page: Page): Promise<string> {
  const response = await page.request.get("/api/v1/session");
  expect(response.status(), "reading the session").toBe(200);
  const session = sessionSchema.parse(await response.json());
  if (!session.signedIn) throw new Error("The session has no signed-in member");
  return session.family.timeZone;
}

/** The event page's My reminders card. */
function myReminders(page: Page): Locator {
  return page.getByRole("region", { name: "My reminders" });
}

/** Sets the default reminder of timed events in the Calendar card of Account › Notifications. */
async function setTimedDefault(page: Page, choice: string): Promise<void> {
  await page.goto("/account/notifications");
  const card = page.getByRole("region", { name: "Calendar" });
  await card.getByLabel("Timed events: remind me").selectOption(choice);
  await card.getByRole("button", { name: "Save reminders" }).click();
  await expect(page.getByText("Reminders saved")).toBeVisible();
}

test("a timed event reminds a member taking part by their default, their own reminders or none, until it is deleted", async ({
  browser,
}) => {
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  await useEnglish(parent);
  const memberId = await memberIdOf(parent);
  const zone = await familyTimeZone(parent);
  const day = await thirdOfNextMonth(parent);
  const start = wallClockMoment(day, "12:00", zone);
  const title = unique("Dentist");
  let eventId = "";

  await test.step("an event the member takes part in reminds them 1 hour before by default", async () => {
    await parent.goto("/calendar/new");
    await parent.getByLabel("Title").fill(title);
    await parent.getByLabel("Start date").fill(day);
    await parent.getByLabel("Start time").fill("12:00");
    await parent
      .getByRole("group", { name: "Taking part" })
      .getByLabel(await displayNameOf(parent))
      .check();
    await parent.getByRole("button", { name: "Make the event" }).click();
    await expect(parent).toHaveURL(/\/calendar\/events\/[^/]+/);
    await expect(parent.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    eventId = new URL(parent.url()).pathname.split("/").at(-1) ?? "";
    await expect(myReminders(parent).getByText("Default: 1 hour before")).toBeVisible();
    expect(storedReminders(CALENDAR_MODULE_KEY, eventId)).toEqual([
      { memberId, moment: start - 60 * MINUTE },
    ]);
  });

  await test.step("setting their own reminder on the event page moves it", async () => {
    const card = myReminders(parent);
    await card.getByRole("button", { name: "Change" }).click();
    await card.getByLabel("Reminder 1").selectOption("15 minutes before");
    await card.getByRole("button", { name: "Save" }).click();
    await expect(card.getByText("Your reminders: 15 minutes before")).toBeVisible();
    expect(storedReminders(CALENDAR_MODULE_KEY, eventId)).toEqual([
      { memberId, moment: start - 15 * MINUTE },
    ]);
  });

  await test.step("turning their reminders off removes it", async () => {
    const card = myReminders(parent);
    await card.getByRole("button", { name: "Turn off" }).click();
    await expect(card.getByText("Off", { exact: true })).toBeVisible();
    expect(storedReminders(CALENDAR_MODULE_KEY, eventId)).toEqual([]);
  });

  await test.step("back on their default, changing it in Account › Notifications re-times it", async () => {
    const card = myReminders(parent);
    await card.getByRole("button", { name: "Use my default" }).click();
    await expect(card.getByText("Default: 1 hour before")).toBeVisible();
    expect(storedReminders(CALENDAR_MODULE_KEY, eventId)).toEqual([
      { memberId, moment: start - 60 * MINUTE },
    ]);

    await setTimedDefault(parent, "1 day before");
    expect(storedReminders(CALENDAR_MODULE_KEY, eventId)).toEqual([
      { memberId, moment: start - 1440 * MINUTE },
    ]);
  });

  await test.step("deleting the event clears it", async () => {
    await parent.goto(`/calendar/events/${eventId}`);
    await expect(parent.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(myReminders(parent).getByText("Default: 1 day before")).toBeVisible();
    await parent.getByRole("button", { name: "Delete", exact: true }).click();
    const dialog = parent.getByRole("dialog", { name: "Delete the event?" });
    await dialog.getByRole("button", { name: "Delete the event" }).click();
    await expect(parent).toHaveURL(/\/calendar$/);
    expect(storedReminders(CALENDAR_MODULE_KEY, eventId)).toEqual([]);
  });
});
