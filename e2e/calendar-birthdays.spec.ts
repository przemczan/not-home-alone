import { sessionSchema } from "@nothomealone/contracts";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import {
  eventForm,
  monthCell,
  monthTitle,
  openView,
  startingWith,
  utcDay,
  viewEvents,
} from "./support/calendar.ts";
import { signedInFamily } from "./support/family.ts";
import { unique } from "./support/shopping-list.ts";
import { familyToday, useEnglish } from "./support/tasks.ts";

/** The signed-in member's id and display name, from their session. */
async function signedInAs(
  page: Page,
): Promise<{ readonly id: string; readonly displayName: string }> {
  const response = await page.request.get("/api/v1/session");
  expect(response.status(), "reading the session").toBe(200);
  const session = sessionSchema.parse(await response.json());
  if (!session.signedIn) throw new Error("The session has no signed-in member");
  return { id: session.member.id, displayName: session.member.displayName };
}

/** A birthday in the calendar screen's Upcoming birthdays, by its name. */
function upcomingBirthday(page: Page, name: string): Locator {
  return page
    .getByRole("list", { name: "Upcoming birthdays" })
    .getByRole("link", { name: startingWith(name) });
}

// Every test shares the instance's one family, whose birthdays the panel lists by date then name,
// so the phone, which would add the same birthdays today, leaves the panel's 5 to the desktop. The
// birthdays are today's, so they fall in the panel and in the month shown, whatever the date.

test("a Child sees the birthday a Parent set in their profile, which opens the profile", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The desktop run alone adds today's birthdays");
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const { id: childId, displayName } = await signedInAs(child);
  const today = await familyToday(parent);
  const born = utcDay(today);

  await test.step("the Parent sets the Child's birthday to today, 8 years ago", async () => {
    await parent.goto(`/members/${childId}`);
    await expect(parent.getByRole("tab", { name: "Profile" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await parent.getByLabel("Day", { exact: true }).selectOption(String(born.getUTCDate()));
    await parent.getByLabel("Month", { exact: true }).selectOption(String(born.getUTCMonth() + 1));
    await parent.getByLabel("Year (optional)").fill(String(born.getUTCFullYear() - 8));
    await parent.getByRole("button", { name: "Save changes" }).click();
    await expect(parent.getByText("Changes saved.")).toBeVisible();
  });

  // The Child's own events alone, so another test's events never fill today's cell.
  await openView(child, `/calendar?view=month&date=${today}&members=${childId}`, monthTitle(today));

  await test.step("the Child sees it in Upcoming birthdays, today, turning 8", async () => {
    await expect(upcomingBirthday(child, displayName)).toContainText("Today · Turns 8");
  });

  await test.step("the month shows it on today, and it opens the Child's profile", async () => {
    const birthday = viewEvents(monthCell(child, today), `🎂 ${displayName} · Turns 8`);
    await expect(birthday).toBeVisible();
    await birthday.click();
    await expect(child).toHaveURL(new RegExp(`/members/${childId}$`));
    await expect(child.getByRole("heading", { level: 1, name: displayName })).toBeVisible();
  });
});

test("a Parent adds Grandma's birthday with her year of birth, and sees the age she turns", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The desktop run alone adds today's birthdays");
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  await useEnglish(parent);
  const { id: parentId } = await signedInAs(parent);
  const grandma = unique("Grandma");
  const today = await familyToday(parent);
  const birthYear = utcDay(today).getUTCFullYear() - 80;

  await test.step("Add birthday opens a yearly all-day Birthday, with a year of birth", async () => {
    await openView(parent, `/calendar?date=${today}`, monthTitle(today));
    const calendarAddress = parent.url();
    await parent.getByRole("link", { name: "Add birthday" }).click();
    await expect(parent).toHaveURL(/\/calendar\/new\?category=birthday$/);
    const form = eventForm(parent);
    await expect(form.getByLabel("Category")).toHaveValue("birthday");
    await expect(form.getByRole("switch", { name: "All day" })).toBeChecked();
    await expect(form.getByLabel("Repeat")).toHaveValue("year");
    await form.getByLabel("Title").fill(grandma);
    await form.getByLabel("Start date").fill(today);
    await form.getByLabel("Year of birth").fill(String(birthYear));
    await form.getByRole("button", { name: "Make the event" }).click();
    // Saving goes back to the calendar the form was opened over.
    await expect(form).toBeHidden();
    await expect(parent).toHaveURL(calendarAddress);
  });

  // The Parent's own events alone, so another test's events never fill today's cell.
  await openView(
    parent,
    `/calendar?view=month&date=${today}&members=${parentId}`,
    monthTitle(today),
  );

  await test.step("Upcoming birthdays and the month show her turning 80", async () => {
    await expect(upcomingBirthday(parent, grandma)).toContainText("Today · Turns 80");
    await expect(viewEvents(monthCell(parent, today), `🎂 ${grandma} · Turns 80`)).toBeVisible();
  });
});
