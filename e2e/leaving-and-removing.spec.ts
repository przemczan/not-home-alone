import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily, signedInMember } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { makeNote, shareNote } from "./support/notes.ts";
import { addItem, itemRow, makeList, openLive, unique } from "./support/shopping-list.ts";

/** Opens a member's page from the Members list, by their display name. */
async function openMemberPage(page: Page, displayName: string): Promise<void> {
  await page.goto("/members");
  await page
    .getByRole("list", { name: "Osoby" })
    .getByRole("link", { name: new RegExp(`^${displayName}`) })
    .click();
  await expect(page).toHaveURL(new RegExp(`^${ORIGIN}/members/[^/]+$`));
  await expect(page.getByRole("heading", { level: 1, name: displayName })).toBeVisible();
}

/** Opens Account › Profile through the avatar menu. */
async function openOwnProfile(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: /^Konto: / }).click();
  await page.getByRole("menuitem", { name: "Profil" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();
}

test("an admin removes a Child, whose item and shared note stay marked removed and whose open session ends", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const { page: child, credentials } = await signedInMember(browser, "child");
  // The support code names a member by their username.
  const displayName = credentials.username;
  const listName = unique("Zakupy");
  const item = unique("Mleko");
  const noteTitle = unique("Lektury");
  try {
    const listId = await makeList(child, listName);
    await addItem(child, listId, item);
    await shareNote(child, await makeNote(child, noteTitle, "Pan Tadeusz"));
    await openLive(child, `/shopping-list/${listId}`);
    await expect(child.getByRole("heading", { level: 1, name: listName })).toBeVisible();

    await test.step("the admin removes the Child on the Child's page", async () => {
      await openMemberPage(admin, displayName);
      await admin.getByRole("button", { name: "Usuń członka" }).click();
      const dialog = admin.getByRole("dialog", {
        name: `Usunąć osobę ${displayName} z rodziny?`,
      });
      await expect(dialog).toBeVisible();
      await expectTouchFriendly(admin);
      await dialog.getByRole("button", { name: "Usuń członka" }).click();
      await expect(admin).toHaveURL(`${ORIGIN}/members`);
      await expect(admin.getByText(`Usunięto osobę ${displayName} z rodziny.`)).toBeVisible();
      await expect(
        admin.getByRole("list", { name: "Osoby" }).getByRole("link", { name: displayName }),
      ).toHaveCount(0);
    });

    await test.step("the Child's open screen signs out without a reload", async () => {
      await expect(child.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
      await expect(child).toHaveURL(/\/sign-in/);
    });

    await test.step("the Child's item stays on the list, under their name marked removed", async () => {
      await admin.goto(`/shopping-list/${listId}`);
      // The row shows who added it by their avatar, named for a screen reader.
      await expect(
        itemRow(admin, item).getByRole("img", {
          name: `Dodane przez ${displayName} (konto usunięte)`,
        }),
      ).toBeVisible();
    });

    await test.step("the Child's shared note stays, under their name marked removed", async () => {
      await admin.goto("/notes");
      await expect(admin.getByRole("link", { name: noteTitle })).toContainText(
        `napisana przez ${displayName} (konto usunięte)`,
      );
    });
  } finally {
    await child.context().close();
    await admin.context().close();
  }
});

test("a Parent who isn't an admin deletes their own account and lands on the sign-in page", async ({
  browser,
}) => {
  const { page: parent, credentials } = await signedInMember(browser, "parent");
  try {
    await openOwnProfile(parent);
    await parent.getByRole("button", { name: "Usuń moje konto" }).click();
    const dialog = parent.getByRole("dialog", { name: "Usunąć konto?" });
    await expect(dialog).toBeVisible();
    await expectTouchFriendly(parent);
    await dialog.getByRole("button", { name: "Usuń moje konto" }).click();

    await expect(parent).toHaveURL(/\/sign-in/);
    await expect(parent.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();

    // Their username is free again: signing in with it fails as an unknown one's does.
    await parent.getByLabel("Nazwa użytkownika").fill(credentials.username);
    await parent.getByLabel("Hasło", { exact: true }).fill(credentials.password);
    await parent.getByRole("button", { name: "Zaloguj się", exact: true }).click();
    await expect(parent.getByText("Nazwa użytkownika lub hasło są nieprawidłowe.")).toBeVisible();
  } finally {
    await parent.context().close();
  }
});

test("the last admin is told they can't delete their account", async ({ browser }) => {
  // Every test shares the instance, where other tests mark more Parents admin, so whoever runs
  // this is never sure to be the last admin; and were they not, the server would delete the first
  // admin every later test signs in as. A Parent of their own stands in, and the server's refusal
  // of the last admin is answered for it: the screen is what this checks.
  const { page: parent } = await signedInMember(browser, "parent");
  try {
    await parent.route("**/api/v1/account", async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      return route.fulfill({
        status: 409,
        contentType: "application/problem+json",
        body: JSON.stringify({ type: "/problems/last-admin", title: "Last admin", status: 409 }),
      });
    });
    await openOwnProfile(parent);
    await parent.getByRole("button", { name: "Usuń moje konto" }).click();
    const dialog = parent.getByRole("dialog", { name: "Usunąć konto?" });
    await dialog.getByRole("button", { name: "Usuń moje konto" }).click();

    await expect(dialog).toBeHidden();
    await expect(
      parent.getByText(
        "Jesteś ostatnim administratorem rodziny, więc nie możesz usunąć konta. Najpierw nadaj te uprawnienia innemu Rodzicowi.",
      ),
    ).toBeVisible();
    await expect(parent).toHaveURL(`${ORIGIN}/account/profile`);
  } finally {
    await parent.context().close();
  }
});
