import { expect, request as playwrightRequest, type Locator, type Page } from "@playwright/test";
import { test } from "./support/test.ts";
import { makeEvent, thirdOfNextMonth } from "./support/calendar.ts";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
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

/** The dialog, a sheet on a phone, that shows a link just made, this once. */
function madeLinkDialog(page: Page): Locator {
  return page.getByRole("dialog", { name: "Your phone calendar link" });
}

/** The address the made link's dialog shows, under its warning, as a read-only "Feed link". */
async function readAddress(page: Page): Promise<string> {
  const dialog = madeLinkDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Shown only this once")).toBeVisible();
  const address = dialog.getByRole("textbox", { name: "Feed link" });
  await expect(address).toHaveAttribute("aria-readonly", "true");
  const url = (await address.innerText()).trim();
  expect(url).toContain("/api/v1/calendar/feed/");
  return url;
}

/** Makes the member's feed link on the settings page and reads its address off the dialog. */
async function makeLink(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  return readAddress(page);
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
  // Copy writes the link to the clipboard, which the test reads back.
  await child.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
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

  await test.step("the child makes a link on the settings page, which shows in a dialog", async () => {
    await child.goto("/calendar");
    await child.getByRole("link", { name: "Calendar settings" }).click();
    await expect(child).toHaveURL(/\/calendar\/settings$/);
    firstUrl = await makeLink(child);
    await expect(
      madeLinkDialog(child).getByRole("link", { name: "Add to calendar" }),
    ).toHaveAttribute("href", /^webcal:/);
  });

  await test.step("the link shows this once: Copy copies it, and only Done closes the dialog", async () => {
    const dialog = madeLinkDialog(child);
    await dialog.getByRole("button", { name: "Copy" }).click();
    await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await child.evaluate(() => navigator.clipboard.readText())).toBe(firstUrl);

    await child.keyboard.press("Escape");
    await child.mouse.click(5, 5);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();

    // Reloaded, the card says a link is active, and never shows it again.
    await child.reload();
    await expect(child.getByRole("button", { name: "Create new link", exact: true })).toBeVisible();
    await expect(child.getByRole("heading", { name: /^Feed link/ })).toBeVisible();
    await expect(madeLinkDialog(child)).toHaveCount(0);
    await expect(child.getByText(firstUrl)).toHaveCount(0);
  });

  await test.step("the address serves the event as a calendar, with no session", async () => {
    const answer = await feedAnswer(firstUrl);
    expect(answer.status).toBe(200);
    expect(answer.type).toContain("text/calendar");
    expect(answer.body).toContain("BEGIN:VCALENDAR");
    expect(answer.body).toContain(title);
  });

  await test.step("a made-over link replaces the old one once confirmed", async () => {
    await child.getByRole("button", { name: "Create new link", exact: true }).click();
    const dialog = child.getByRole("dialog", { name: "Create a new link?" });
    await dialog.getByRole("button", { name: "Create new link" }).click();
    secondUrl = await readAddress(child);
    expect(secondUrl).not.toBe(firstUrl);
    await madeLinkDialog(child).getByRole("button", { name: "Done" }).click();
    await expect(madeLinkDialog(child)).toBeHidden();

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
    await madeLinkDialog(other).getByRole("button", { name: "Done" }).click();
    await other.getByRole("button", { name: "Turn off feed", exact: true }).click();
    const dialog = other.getByRole("dialog", { name: "Turn off the feed?" });
    await dialog.getByRole("button", { name: "Turn off feed" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(other.getByRole("button", { name: "Create link", exact: true })).toBeVisible();
    expect((await feedAnswer(url)).status).toBe(404);
  });
});
