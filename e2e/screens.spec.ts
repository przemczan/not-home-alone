import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { locationMapRoutes, webhooksRoutes, type LocationMap } from "@nothomealone/contracts";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { makeRoom } from "./support/chat.ts";
import { makeDocument } from "./support/documents.ts";
import { memberIdByUsername, signedInFamily, signedInMember } from "./support/family.ts";
import { apiHeaders, ORIGIN } from "./support/instance.ts";
import { expectConsistentScreen } from "./support/layout.ts";
import { makeNote } from "./support/notes.ts";
import { memberIdOf } from "./support/notifications.ts";
import { makeList, unique } from "./support/shopping-list.ts";

/**
 * The consistency sweep (docs/design-system/research/remaining-screens.html › The consistency
 * pass): an admin opens every route of router.tsx and of each module's surface, and a signed-out
 * visitor the signed-out pages, each checked by expectConsistentScreen and saved full page under
 * .office/screenshots/<project>/ for review. The screenshots are for people to look at, not
 * baselines.
 */

/** The ids the detail routes need, made once per worker. */
interface Made {
  readonly memberId: string;
  readonly listId: string;
  readonly eventPath: string;
  readonly roomId: string;
  readonly taskId: string;
  readonly noteId: string;
  readonly versionId: string;
  readonly documentId: string;
  readonly webhookId: string;
}

/** The map's answer in a family with no map set up. */
const noMap: LocationMap = {
  source: "map-file",
  ready: false,
  attribution: "",
  style: null,
  googleMapsInPlayApp: false,
};

interface Screen {
  /** The screenshot's name, and the test's. */
  readonly name: string;
  readonly path: (made: Made) => string;
}

/**
 * Every signed-in route. Left out: /account/new-password, which leads home unless the member signed
 * in with a one-time password, so it is visited with the signed-out screens; /tasks/points and /tasks/rewards, which only lead to Rewards; and
 * /sign-in, /setup and /join, which lead home once signed in and are visited signed out below.
 */
const signedInScreens: readonly Screen[] = [
  { name: "home", path: () => "/" },
  { name: "members", path: () => "/members" },
  { name: "member", path: (made) => `/members/${made.memberId}` },
  { name: "notifications", path: () => "/notifications" },
  { name: "settings-modules", path: () => "/settings/modules" },
  { name: "settings-family", path: () => "/settings/family" },
  { name: "settings-files", path: () => "/settings/files" },
  { name: "settings-email", path: () => "/settings/email" },
  { name: "settings-backups", path: () => "/settings/backups" },
  { name: "settings-updates", path: () => "/settings/updates" },
  { name: "settings-sign-in", path: () => "/settings/sign-in" },
  { name: "settings-integrations", path: () => "/settings/integrations" },
  {
    name: "settings-webhook",
    path: (made) => `/settings/integrations/webhooks/${made.webhookId}`,
  },
  { name: "settings-audit-log", path: () => "/settings/audit-log" },
  { name: "account-profile", path: () => "/account/profile" },
  { name: "account-sign-in-methods", path: () => "/account/sign-in-methods" },
  { name: "account-notifications", path: () => "/account/notifications" },
  { name: "account-sign-ins", path: () => "/account/sign-ins" },
  { name: "account-sessions", path: () => "/account/sessions" },
  { name: "account-assistants", path: () => "/account/assistants" },
  { name: "shopping-lists", path: () => "/shopping-list" },
  { name: "shopping-list", path: (made) => `/shopping-list/${made.listId}` },
  { name: "shopping-categories", path: () => "/shopping-list/categories" },
  { name: "shopping-history", path: () => "/shopping-list/history" },
  { name: "calendar", path: () => "/calendar" },
  { name: "calendar-new-event", path: () => "/calendar/new" },
  { name: "calendar-event", path: (made) => made.eventPath },
  { name: "calendar-birthdays", path: () => "/calendar/birthdays" },
  { name: "calendar-settings", path: () => "/calendar/settings" },
  { name: "chat", path: () => "/chat" },
  { name: "chat-conversation", path: (made) => `/chat/${made.roomId}` },
  { name: "tasks", path: () => "/tasks" },
  { name: "tasks-new", path: () => "/tasks/new" },
  { name: "task", path: (made) => `/tasks/${made.taskId}` },
  { name: "rewards", path: () => "/rewards" },
  { name: "rewards-points", path: () => "/rewards/points" },
  { name: "notes", path: () => "/notes" },
  { name: "notes-new", path: () => "/notes/new" },
  { name: "note", path: (made) => `/notes/${made.noteId}` },
  { name: "note-history", path: (made) => `/notes/${made.noteId}/history` },
  {
    name: "note-version",
    path: (made) => `/notes/${made.noteId}/history/${made.versionId}`,
  },
  { name: "documents", path: () => "/documents" },
  { name: "documents-new", path: () => "/documents/new" },
  { name: "document", path: (made) => `/documents/${made.documentId}` },
  { name: "location-sharing", path: () => "/location/sharing" },
  { name: "location-places", path: () => "/location/places" },
  { name: "location-reminders", path: () => "/location/reminders" },
  { name: "not-found", path: () => "/no-such-page" },
];

/** The signed-out pages, opened without a link. */
const signedOutScreens = [
  { name: "sign-in", path: "/sign-in" },
  { name: "setup", path: "/setup" },
  { name: "join", path: "/join" },
] as const;

/** The `id` of a JSON answer, and its `occurrence` when it has one. */
async function idOf(
  answer: { json: () => Promise<unknown> },
  what: string,
): Promise<{ id: string; occurrence?: string }> {
  const body: unknown = await answer.json();
  if (typeof body === "object" && body !== null && "id" in body && typeof body.id === "string") {
    const occurrence =
      "occurrence" in body && typeof body.occurrence === "string" ? body.occurrence : undefined;
    return occurrence === undefined ? { id: body.id } : { id: body.id, occurrence };
  }
  throw new Error(`The ${what} made has no id`);
}

/** Makes, through the API as the admin, whatever the detail routes open. */
async function makeEverything(page: Page): Promise<Made> {
  const today = new Date().toISOString().slice(0, 10);

  const task = await page.request.post("/api/v1/tasks", {
    headers: apiHeaders,
    data: { title: unique("Screens task") },
  });
  expect(task.status(), "making a task").toBe(201);

  const event = await page.request.post("/api/v1/calendar/events", {
    headers: apiHeaders,
    data: { title: unique("Screens event"), allDay: true, start: today, end: today },
  });
  expect(event.status(), "making an event").toBe(201);
  const madeEvent = await idOf(event, "event");
  const at =
    madeEvent.occurrence === undefined
      ? ""
      : `?${new URLSearchParams({ at: madeEvent.occurrence }).toString()}`;

  const noteId = await makeNote(page, unique("Screens note"), "Some text.");
  const versions = await page.request.get(`/api/v1/notes/notes/${noteId}/versions`);
  expect(versions.status(), "listing the note's versions").toBe(200);
  const listed: unknown = await versions.json();
  const first: unknown =
    typeof listed === "object" &&
    listed !== null &&
    "versions" in listed &&
    Array.isArray(listed.versions)
      ? (listed.versions as unknown[])[0]
      : undefined;
  if (
    typeof first !== "object" ||
    first === null ||
    !("id" in first) ||
    typeof first.id !== "string"
  ) {
    throw new Error("The note made has no version");
  }

  const webhook = await page.request.post("/api/v1/webhooks", {
    headers: apiHeaders,
    data: {
      name: unique("Screens webhook"),
      address: "https://webhook.example/family",
      inHomeNetwork: false,
      // No test's family shares where it is, so nothing is ever sent.
      events: ["someone-gets-home-or-leaves"],
    },
  });
  expect(webhook.status(), "making a webhook").toBe(201);
  const madeWebhook = webhooksRoutes.createWebhook.responses[201].parse(await webhook.json());

  return {
    memberId: await memberIdOf(page),
    listId: await makeList(page, unique("Screens list")),
    eventPath: `/calendar/events/${madeEvent.id}${at}`,
    roomId: await makeRoom(page, unique("Screens room")),
    taskId: (await idOf(task, "task")).id,
    noteId,
    versionId: first.id,
    documentId: await makeDocument(page, { title: unique("Screens document"), expiresOn: today }),
    webhookId: madeWebhook.webhook.id,
  };
}

/** Waits until the page has loaded what it shows: nothing busy, its h1 shown, the network quiet. */
async function waitForContent(page: Page): Promise<void> {
  // A missing h1 is expectConsistentScreen's to report, by name, rather than a timeout's.
  await page
    .locator("h1")
    .first()
    .waitFor({ state: "visible", timeout: 10_000 })
    .catch(() => undefined);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  // The live updates' socket keeps a connection open, so a page may never go fully idle.
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => undefined);
}

/** Saves the page, full length, for review: .office/screenshots/<project>/<name>.png. */
async function saveScreenshot(page: Page, name: string): Promise<void> {
  await page.screenshot({
    path: join(".office", "screenshots", test.info().project.name, `${name}.png`),
    fullPage: true,
  });
}

test.describe("every signed-in screen, as an admin", () => {
  let admin: Page;
  let made: Made;

  test.beforeAll(async ({ browser }) => {
    [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
    made = await makeEverything(admin);
    // e2e/location-map.spec.ts picks a hosted map for the whole instance, whose tiles would come from
    // the internet, so these screens always show the family without one.
    await admin.route(`**${locationMapRoutes.getLocationMap.path}?*`, (route) =>
      route.fulfill({ json: noMap }),
    );
  });

  test.afterAll(async () => {
    await admin.context().close();
  });

  for (const screen of signedInScreens) {
    test(screen.name, async () => {
      await admin.goto(screen.path(made));
      await waitForContent(admin);
      await saveScreenshot(admin, screen.name);
      await expectConsistentScreen(admin, { sameHeaderPosition: true });
    });
  }
});

test("second-step-banner", async ({ browser }) => {
  // An admin without a second step: a Parent the first admin marks admin.
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const { page: parent, credentials } = await signedInMember(browser, "parent");
  try {
    const memberId = await memberIdByUsername(admin, credentials.username);
    const marked = await admin.request.put(`/api/v1/members/${memberId}/admin`, {
      headers: apiHeaders,
      data: { isAdmin: true },
    });
    expect(marked.status(), "marking the Parent admin").toBe(200);

    await parent.goto("/");
    await expect(
      parent.getByRole("link", { name: "Dodaj klucz dostępu lub aplikację" }),
    ).toBeVisible();
    await waitForContent(parent);
    await saveScreenshot(parent, "second-step-banner");
    // The banner sits under the page header, so the title stays where every page has it.
    await expectConsistentScreen(parent, { sameHeaderPosition: true });
  } finally {
    await admin.context().close();
    await parent.context().close();
  }
});

test.describe("every signed-out screen", () => {
  for (const screen of signedOutScreens) {
    test(screen.name, async ({ page }) => {
      await page.goto(screen.path);
      await waitForContent(page);
      await saveScreenshot(page, screen.name);
      await expectConsistentScreen(page);
    });
  }

  test("new-password", async ({ browser }) => {
    const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
    const { page: child, credentials } = await signedInMember(browser, "child");
    try {
      const oneTimePassword = `jednorazowe ${randomUUID()}`;
      const memberId = await memberIdByUsername(admin, credentials.username);
      const set = await admin.request.post(`/api/v1/members/${memberId}/one-time-password`, {
        headers: apiHeaders,
        data: { password: oneTimePassword },
      });
      expect(set.status(), "setting a one-time password").toBe(204);

      await child.goto("/sign-in");
      await child.getByLabel("Nazwa użytkownika").fill(credentials.username);
      await child.getByLabel("Hasło", { exact: true }).fill(oneTimePassword);
      await child.getByRole("button", { name: "Zaloguj się", exact: true }).click();
      await expect(child).toHaveURL(`${ORIGIN}/account/new-password`);

      await waitForContent(child);
      await saveScreenshot(child, "new-password");
      await expectConsistentScreen(child);
    } finally {
      await admin.context().close();
      await child.context().close();
    }
  });
});
