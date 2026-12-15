import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { firstAdmin } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { makeList, openLive, unique } from "./support/shopping-list.ts";

// The shopping list. Its permission is the Child's own, so this runs beside the others.
const MODULE_NAME = "Lista zakupów";

/** The signed-in member's id, as the session gives it. */
async function memberIdOf(page: Page): Promise<string> {
  const response = await page.request.get("/api/v1/session");
  expect(response.status(), "reading the session").toBe(200);
  const session: unknown = await response.json();
  if (
    typeof session === "object" &&
    session !== null &&
    "member" in session &&
    typeof session.member === "object" &&
    session.member !== null &&
    "id" in session.member &&
    typeof session.member.id === "string"
  ) {
    return session.member.id;
  }
  throw new Error("The session names no signed-in member");
}

/**
 * Saves the Permissions section. The server is made to ask for the password first, as it does
 * once the sign-in has aged.
 */
async function savePermissions(admin: Page, memberId: string): Promise<void> {
  await admin.route(
    `**/api/v1/members/${memberId}/permissions`,
    (route) =>
      route.fulfill({
        status: 403,
        contentType: "application/problem+json",
        json: {
          // problemTypes.recentSignInRequired in @nothomealone/contracts.
          type: "/problems/recent-sign-in-required",
          title: "Recent sign-in required",
          status: 403,
        },
      }),
    { times: 1 },
  );
  await admin.getByRole("button", { name: "Zapisz uprawnienia" }).click();

  const dialog = admin.getByRole("dialog", { name: "Potwierdź hasło" });
  await dialog.getByLabel("Hasło", { exact: true }).fill(firstAdmin().password);
  await dialog.getByRole("button", { name: "Potwierdź", exact: true }).click();
  await expect(dialog).toBeHidden();
  // The first save's toast may still be there at the second.
  await expect(admin.getByText("Zapisano uprawnienia.").last()).toBeVisible();
  await expect(admin.getByRole("button", { name: "Zapisz uprawnienia" })).toBeDisabled();
}

test("a Parent takes a Child's module away, and the Child's open screen loses it without a reload", async ({
  browser,
}) => {
  const [admin, child] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "child" },
  ]);
  const childId = await memberIdOf(child);
  const listName = unique("Do szkoły");
  const listId = await makeList(child, listName);

  await openLive(child, `/shopping-list/${listId}`);
  await expect(child.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  const nav = child.getByRole("navigation", { name: "Główne" });
  await expect(nav.getByRole("link", { name: MODULE_NAME })).toBeVisible();

  await admin.goto(`/members/${childId}?tab=permissions`);
  await expect(admin.getByRole("tab", { name: "Uprawnienia" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const row = admin.getByRole("group", { name: MODULE_NAME });
  await expect(row.getByRole("radio", { name: "Edycja" })).toBeChecked();
  await expect(row.getByText("Domyślnie dla roli: Edycja")).toBeVisible();
  await expect(admin.getByRole("button", { name: "Zapisz uprawnienia" })).toBeDisabled();
  await expectTouchFriendly(admin);

  await test.step("none: the Child's entry goes and the list's screen says it isn't available", async () => {
    await row.getByRole("radio", { name: "Brak" }).click();
    await expect(row.getByText("Inne niż domyślne")).toBeVisible();
    await expectTouchFriendly(admin);
    await savePermissions(admin, childId);
    await expect(row.getByRole("radio", { name: "Brak" })).toBeChecked();

    await expect(child.getByRole("heading", { name: "Niedostępne" })).toBeVisible();
    await expect(nav.getByRole("link", { name: MODULE_NAME })).toHaveCount(0);
    await expect(child.getByRole("heading", { level: 1, name: listName })).toHaveCount(0);
  });

  await test.step("back to the role default: the entry and the list come back", async () => {
    await row.getByRole("button", { name: "Przywróć domyślne" }).click();
    await expect(row.getByRole("radio", { name: "Edycja" })).toBeChecked();
    await expect(row.getByText("Inne niż domyślne")).toHaveCount(0);
    await savePermissions(admin, childId);

    await expect(nav.getByRole("link", { name: MODULE_NAME })).toBeVisible();
    await expect(child.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  });
});
