import { expect, request as playwrightRequest, type Page } from "@playwright/test";
import { test } from "./support/test.ts";
import { makeEvent, thirdOfNextMonth } from "./support/calendar.ts";
import { signedInFamily } from "./support/family.ts";
import { unique } from "./support/shopping-list.ts";
import { useEnglish, useLettersName } from "./support/tasks.ts";

/** The status and body of a feed address fetched with no session. */
async function feedAnswer(url: string): Promise<{ status: number; type: string; body: string }> {
  const anonymous = await playwrightRequest.newContext();
  try {
    const response = await anonymous.get(url);
    return {
      status: response.status(),
      type: response.headers()["content-type"] ?? "",
      body: await response.text(),
    };
  } finally {
    await anonymous.dispose();
  }
}

/** The address the card shows: a group named "Feed link" holding it as text. */
async function readAddress(page: Page): Promise<string> {
  const address = page.getByRole("group", { name: "Feed link" }).locator("code");
  await expect(address).toBeVisible();
  return (await address.innerText()).trim();
}

/** Makes the member's feed link on the settings page and reads its address off the card. */
async function makeLink(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Make link", exact: true }).click();
  const url = await readAddress(page);
  expect(url).toContain("/api/v1/calendar/feed/");
  return url;
}

test("a member makes a phone calendar link that serves their events, replaces it, and an admin ends another member's", async ({
  browser,
}) => {
  // Three members sign in first, and each step waits on the server.
  test.slow();
  const [admin, parent, child, other] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "parent" },
    { role: "child" },
    { role: "child" },
  ]);
  // The first admin is every test's, and the others read its screens in Polish, so it stays in
  // Polish: switching it to English would change their screens while they run.
  await useEnglish(parent);
  await useEnglish(child);
  await useEnglish(other);
  const childName = await useLettersName(child, "Kid");
  const title = unique("Feed picnic");
  let firstUrl = "";
  let secondUrl = "";

  await test.step("a Parent makes an event", async () => {
    await makeEvent(parent, {
      title,
      startDate: await thirdOfNextMonth(parent),
      startTime: "11:00",
    });
  });

  await test.step("the child makes a link on the settings page and sees the card", async () => {
    await child.goto("/calendar");
    await child.getByRole("link", { name: "Phone calendar" }).click();
    await expect(child).toHaveURL(/\/calendar\/settings$/);
    firstUrl = await makeLink(child);
    await expect(child.getByRole("button", { name: "Copy" })).toBeVisible();
    await expect(child.getByRole("link", { name: "Add to calendar" })).toHaveAttribute(
      "href",
      /^webcal:/,
    );
  });

  await test.step("the address serves the event as a calendar, with no session", async () => {
    const answer = await feedAnswer(firstUrl);
    expect(answer.status).toBe(200);
    expect(answer.type).toContain("text/calendar");
    expect(answer.body).toContain("BEGIN:VCALENDAR");
    expect(answer.body).toContain(title);
  });

  await test.step("a made-over link replaces the old one once confirmed", async () => {
    await child.getByRole("button", { name: "Done" }).click();
    await child.getByRole("button", { name: "Make a new link", exact: true }).click();
    const dialog = child.getByRole("dialog", { name: "Make a new link?" });
    await dialog.getByRole("button", { name: "Make new link" }).click();
    secondUrl = await readAddress(child);
    expect(secondUrl).not.toBe(firstUrl);

    expect((await feedAnswer(firstUrl)).status).toBe(404);
    const answer = await feedAnswer(secondUrl);
    expect(answer.status).toBe(200);
    expect(answer.body).toContain("BEGIN:VCALENDAR");
  });

  await test.step("a made-up address answers 404", async () => {
    const wrong = secondUrl.replace(/\/[^/]+\.ics$/, "/not-a-real-token.ics");
    expect((await feedAnswer(wrong)).status).toBe(404);
  });

  await test.step("the admin sees the child's link and ends it once confirmed", async () => {
    await admin.goto("/calendar/settings");
    const row = admin.getByRole("row").filter({ hasText: childName });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Zakończ link" }).click();
    const dialog = admin.getByRole("dialog", {
      name: `Zakończyć link użytkownika ${childName}?`,
    });
    await dialog.getByRole("button", { name: "Zakończ link" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(admin.getByRole("row").filter({ hasText: childName })).toHaveCount(0);

    expect((await feedAnswer(secondUrl)).status).toBe(404);
  });

  await test.step("the other child turns their own feed off once confirmed", async () => {
    await other.goto("/calendar/settings");
    const url = await makeLink(other);
    expect((await feedAnswer(url)).status).toBe(200);
    await other.getByRole("button", { name: "Done" }).click();
    await other.getByRole("button", { name: "Turn off feed", exact: true }).click();
    const dialog = other.getByRole("dialog", { name: "Turn off the feed?" });
    await dialog.getByRole("button", { name: "Turn off feed" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(other.getByRole("button", { name: "Make link", exact: true })).toBeVisible();
    expect((await feedAnswer(url)).status).toBe(404);
  });
});
