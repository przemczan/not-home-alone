import { sessionSchema, type MemberColour } from "@nothomealone/contracts";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import {
  addDays,
  chooseView,
  eventForm,
  makeEvent,
  monthCell,
  monthTitle,
  occurrenceAddress,
  openView,
  renameEvent,
  startingWith,
  thirdOfNextMonth,
  utcDay,
  viewEvents,
} from "./support/calendar.ts";
import { watchCspViolations } from "./support/csp.ts";
import { signedInFamily } from "./support/family.ts";
import { expectFormOpensForTheWidth, isPhone } from "./support/layout.ts";
import { memberColourStyle } from "./support/members.ts";
import { unique } from "./support/shopping-list.ts";
import { dayAfter, useEnglish } from "./support/tasks.ts";

/** The signed-in member as the session gives it: whose events the filter keeps, and their colour. */
async function signedInAs(
  page: Page,
): Promise<{ readonly id: string; readonly displayName: string; readonly colour: MemberColour }> {
  const response = await page.request.get("/api/v1/session");
  expect(response.status(), "reading the session").toBe(200);
  const session = sessionSchema.parse(await response.json());
  if (!session.signedIn) throw new Error("The session has no signed-in member");
  const { id, displayName, colour } = session.member;
  return { id, displayName, colour };
}

/** A month day's link in the phone's month, named by its date: "January 10, 2027". */
function dayLinkName(day: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(utcDay(day));
}

/** The heading of the phone's day list: "Sunday, January 10, 2027". */
function dayHeading(day: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "full", timeZone: "UTC" }).format(utcDay(day));
}

// Events are made at midday and mid-afternoon on the family's clock, so they fall on the same day
// in whatever zone the browser's clock is, which the views show times in.

test("a Parent's weekly and private events show in the month, week, day and list views, in their colour", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The phone's month draws dots, not events");
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  await useEnglish(parent);
  const cspViolations = await watchCspViolations(parent);
  const me = await signedInAs(parent);
  const weekly = unique("Swimming lesson");
  const privately = unique("Dentist");
  const start = await thirdOfNextMonth(parent);
  const weeks = [0, 7, 14, 21].map((days) => addDays(start, days));
  const colourStyle = memberColourStyle(me.colour);

  await test.step("the Parent makes a weekly event and a private one", async () => {
    await makeEvent(parent, {
      title: weekly,
      startDate: start,
      startTime: "12:00",
      repeat: "Weeks",
    });
    await makeEvent(parent, {
      title: privately,
      startDate: start,
      startTime: "15:00",
      private: true,
    });
  });

  // Only the Parent's own events, so another test's events never fill a day of the grid.
  await openView(parent, `/calendar?view=month&date=${start}&members=${me.id}`, monthTitle(start));

  await test.step("the month shows the weekly event on each of its weeks, in the Parent's colour", async () => {
    for (const day of weeks) {
      await expect(viewEvents(monthCell(parent, day), weekly)).toHaveCount(1);
    }
    await expect(viewEvents(monthCell(parent, dayAfter(start)), weekly)).toHaveCount(0);
    await expect(viewEvents(parent, weekly).first()).toHaveAttribute("style", colourStyle);
    const dentist = viewEvents(monthCell(parent, start), privately);
    await expect(dentist).toBeVisible();
    await expect(dentist).toHaveAttribute("style", colourStyle);
    await expect(dentist.getByRole("img", { name: "Private" })).toBeVisible();
  });

  await test.step("the week and the day show one of each", async () => {
    await chooseView(parent, "Week");
    await expect(parent).toHaveURL(/[?&]view=week(&|$)/);
    await expect(viewEvents(parent, weekly)).toHaveCount(1);
    await expect(viewEvents(parent, weekly)).toHaveAttribute("style", colourStyle);
    await expect(viewEvents(parent, privately)).toHaveCount(1);
    await expect(viewEvents(parent, privately).getByRole("img", { name: "Private" })).toBeVisible();

    await chooseView(parent, "Day");
    await expect(parent).toHaveURL(/[?&]view=day(&|$)/);
    await expect(viewEvents(parent, weekly)).toHaveCount(1);
    await expect(viewEvents(parent, privately)).toHaveCount(1);
  });

  await test.step("the list shows the month's occurrences", async () => {
    await chooseView(parent, "List");
    await expect(parent).toHaveURL(/[?&]view=list(&|$)/);
    await expect(viewEvents(parent, privately)).toHaveCount(1);
    await expect(viewEvents(parent, weekly).nth(3)).toBeVisible();
    expect(
      await viewEvents(parent, weekly).count(),
      "weekly occurrences in the month",
    ).toBeGreaterThanOrEqual(4);
    await expect(viewEvents(parent, weekly).first()).toHaveAttribute("style", colourStyle);
  });

  await test.step("clicking a month day opens the New event form on that day, all day", async () => {
    await chooseView(parent, "Month");
    const free = dayAfter(start);
    const monthAddress = parent.url();
    await monthCell(parent, free)
      .getByRole("link", { name: /^New event on / })
      .click();
    await expect(parent).toHaveURL(new RegExp(`/calendar/new\\?date=${free}$`));
    const form = eventForm(parent);
    await expect(form).toBeVisible();
    await expectFormOpensForTheWidth(parent, form);
    await expect(form.getByRole("switch", { name: "All day" })).toBeChecked();
    await expect(form.getByLabel("Start date")).toHaveValue(free);
    await expect(form.getByLabel("End date")).toHaveValue(free);
    // Cancel goes back to the month as it was.
    await form.getByRole("button", { name: "Cancel" }).click();
    await expect(form).toBeHidden();
    await expect(parent).toHaveURL(monthAddress);
  });

  await test.step("an occurrence of the weekly event opens its page at that occurrence", async () => {
    await viewEvents(monthCell(parent, weeks[1] ?? start), weekly).click();
    await expect(parent).toHaveURL(occurrenceAddress(weeks[1] ?? start, "12:00"));
    await expect(parent.getByRole("heading", { name: weekly, level: 1 })).toBeVisible();
  });

  expect(await cspViolations()).toEqual([]);
});

test("the member filter keeps the events of the members picked", async ({ browser }) => {
  const [parent, otherParent] = await signedInFamily(browser, [
    { role: "parent" },
    { role: "parent" },
  ]);
  await useEnglish(parent);
  await useEnglish(otherParent);
  const me = await signedInAs(parent);
  const other = await signedInAs(otherParent);
  const mine = unique("Parents' evening");
  const theirs = unique("Football match");
  const day = await thirdOfNextMonth(parent);

  await makeEvent(parent, { title: mine, startDate: day, startTime: "12:00" });
  await makeEvent(otherParent, { title: theirs, startDate: day, startTime: "13:00" });

  await openView(parent, `/calendar?view=list&date=${day}`, monthTitle(day));
  await expect(viewEvents(parent, mine)).toBeVisible();
  await expect(viewEvents(parent, theirs)).toBeVisible();

  // A phone folds the filters behind "Filters".
  if (isPhone(parent)) await parent.getByRole("button", { name: /^Filters/ }).click();
  const whose = parent.getByRole("group", { name: "Whose events" });
  await test.step("picking the Parent alone hides the other Parent's event", async () => {
    await whose.getByRole("button", { name: me.displayName, exact: true }).click();
    await expect(whose.getByRole("button", { name: me.displayName, exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(parent).toHaveURL(new RegExp(`[?&]members=${me.id}(&|$)`));
    await expect(viewEvents(parent, theirs)).toHaveCount(0);
    await expect(viewEvents(parent, mine)).toBeVisible();
  });

  await test.step("picking the other Parent too shows both", async () => {
    await whose.getByRole("button", { name: other.displayName, exact: true }).click();
    await expect(parent).toHaveURL(new RegExp(`[?&]members=${me.id}(,|%2C)${other.id}(&|$)`));
    await expect(viewEvents(parent, theirs)).toBeVisible();
    await expect(viewEvents(parent, mine)).toBeVisible();
  });

  await test.step("leaving the other Parent alone hides the Parent's own event", async () => {
    await whose.getByRole("button", { name: me.displayName, exact: true }).click();
    await expect(parent).toHaveURL(new RegExp(`[?&]members=${other.id}(&|$)`));
    await expect(viewEvents(parent, mine)).toHaveCount(0);
    await expect(viewEvents(parent, theirs)).toBeVisible();
  });
});

test("another Parent's new and renamed events show live, without a reload", async ({ browser }) => {
  const [parent, otherParent] = await signedInFamily(browser, [
    { role: "parent" },
    { role: "parent" },
  ]);
  await useEnglish(parent);
  await useEnglish(otherParent);
  const cspViolations = await watchCspViolations(parent);
  const title = unique("Piano recital");
  const renamed = unique("Violin recital");
  const day = await thirdOfNextMonth(parent);

  await openView(parent, `/calendar?view=list&date=${day}`, monthTitle(day));
  const address = parent.url();

  await test.step("the other Parent makes an event, which shows at once", async () => {
    await makeEvent(otherParent, { title, startDate: day, startTime: "12:00" });
    await expect(viewEvents(parent, title)).toBeVisible();
  });

  await test.step("the other Parent renames it, which shows at once", async () => {
    await renameEvent(otherParent, renamed);
    await expect(eventForm(otherParent, "Edit the event")).toHaveCount(0);
    await expect(otherParent.getByRole("heading", { name: renamed, level: 1 })).toBeVisible();

    await expect(viewEvents(parent, renamed)).toBeVisible();
    await expect(viewEvents(parent, title)).toHaveCount(0);
  });

  expect(parent.url(), "the screen wasn't left").toBe(address);
  expect(await cspViolations()).toEqual([]);
});

test("a phone's month shows each day's dots, and lists the day tapped", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "The compact month is a phone's");
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  await useEnglish(parent);
  const cspViolations = await watchCspViolations(parent);
  const me = await signedInAs(parent);
  const weekly = unique("Swimming lesson");
  const start = await thirdOfNextMonth(parent);
  const nextWeek = addDays(start, 7);

  await makeEvent(parent, { title: weekly, startDate: start, startTime: "12:00", repeat: "Weeks" });
  // Only the Parent's own events, so another test's never add dots.
  await openView(parent, `/calendar?date=${start}&members=${me.id}`, monthTitle(start));

  await test.step("the days of the weekly event have a dot in the Parent's colour, and no bars", async () => {
    for (const day of [start, nextWeek]) {
      const dots = monthCell(parent, day).locator("[data-dot]");
      await expect(dots).toHaveCount(1);
      await expect(dots).toHaveAttribute("data-dot", me.colour);
    }
    await expect(monthCell(parent, dayAfter(start)).locator("[data-dot]")).toHaveCount(0);
    await expect(viewEvents(parent, weekly)).toHaveCount(0);
  });

  await test.step("the day in the address is listed below the grid", async () => {
    await expect(parent.getByRole("heading", { name: dayHeading(start), level: 2 })).toBeVisible();
    const list = parent.getByRole("list", { name: dayHeading(start) });
    await expect(list.getByRole("link", { name: startingWith(weekly) })).toBeVisible();
  });

  await test.step("tapping another day lists its events, each opening its occurrence", async () => {
    await parent.getByRole("link", { name: dayLinkName(nextWeek), exact: true }).click();
    await expect(parent).toHaveURL(new RegExp(`[?&]date=${nextWeek}(&|$)`));
    await expect(
      parent.getByRole("link", { name: dayLinkName(nextWeek), exact: true }),
    ).toHaveAttribute("aria-current", "true");
    const list = parent.getByRole("list", { name: dayHeading(nextWeek) });
    await list.getByRole("link", { name: startingWith(weekly) }).click();
    await expect(parent).toHaveURL(occurrenceAddress(nextWeek, "12:00"));
    await expect(parent.getByRole("heading", { name: weekly, level: 1 })).toBeVisible();
  });

  await test.step("a day with nothing planned says so", async () => {
    await openView(parent, `/calendar?date=${dayAfter(start)}&members=${me.id}`, monthTitle(start));
    await expect(parent.getByText("Nothing planned.")).toBeVisible();
  });

  await test.step("New event on this day opens the New event form on that day, all day", async () => {
    const free = dayAfter(start);
    await parent.getByRole("link", { name: "New event on this day" }).click();
    await expect(parent).toHaveURL(new RegExp(`/calendar/new\\?date=${free}$`));
    const form = eventForm(parent);
    await expect(form).toBeVisible();
    await expectFormOpensForTheWidth(parent, form);
    await expect(form.getByRole("switch", { name: "All day" })).toBeChecked();
    await expect(form.getByLabel("Start date")).toHaveValue(free);
    await expect(form.getByLabel("End date")).toHaveValue(free);
    // Cancel goes back to the month at that day.
    await form.getByRole("button", { name: "Cancel" }).click();
    await expect(form).toBeHidden();
    await expect(parent).toHaveURL(new RegExp(`/calendar\\?date=${free}&members=${me.id}$`));
  });

  expect(await cspViolations()).toEqual([]);
});
