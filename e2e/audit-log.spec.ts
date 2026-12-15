import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily, signedInMember } from "./support/family.ts";
import { apiHeaders } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { goTo } from "./support/navigation.ts";

// Switching the module changes it for every test on the instance, so this file runs in a project
// of its own, after the switching one (the `audit-log` project in playwright.config.ts), and
// leaves the module on as it found it.

const MODULE_NAME = "Lista zakupów";

/** Today in the browser's time zone, as a date input takes it: `YYYY-MM-DD`. */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${String(now.getFullYear())}-${month}-${day}`;
}

async function switchModule(admin: Page, on: boolean): Promise<void> {
  const toggle = admin.getByRole("switch", { name: MODULE_NAME });
  await toggle.click();
  const state = admin
    .getByRole("listitem")
    .filter({ has: toggle })
    .getByText(on ? "Włączony" : "Wyłączony", { exact: true });
  await expect(state).toBeVisible();
}

test("an admin finds their sign-in and a module switch in Settings › Audit log", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  await admin.goto("/");
  await goTo(admin, "Ustawienia");
  await expect(admin.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeVisible();
  await switchModule(admin, false);
  await switchModule(admin, true);

  await admin
    .getByRole("navigation", { name: "Sekcje ustawień" })
    .getByRole("link", { name: "Dziennik zdarzeń" })
    .click();
  await expect(admin.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeVisible();
  await expect(admin.getByLabel("Przechowuj wpisy przez")).toHaveValue(/^\d+$/);

  // The first admin's events from today: this test's sign-in, and both switches after it.
  await admin.getByLabel("Osoba").selectOption({ label: "Mama" });
  await admin.getByLabel("Od", { exact: true }).fill(today());
  const todays = admin.getByRole("region", { name: "Dziś" });
  await expect(todays.getByText("Moduł Lista zakupów został wyłączony.").first()).toBeVisible();
  await expect(todays.getByText("Moduł Lista zakupów został włączony.").first()).toBeVisible();
  await expect(todays.getByText("Logowanie", { exact: true }).first()).toBeVisible();
  await expectTouchFriendly(admin);

  // Narrowed to one event, the others go.
  await admin.getByLabel("Zdarzenie").selectOption({ label: "Przełączenie modułu" });
  await expect(todays.getByText("Logowanie", { exact: true })).toHaveCount(0);
  await expect(todays.getByText("Moduł Lista zakupów został włączony.").first()).toBeVisible();

  await admin.getByLabel("Zdarzenie").selectOption({ label: "Wszystkie zdarzenia logowania" });
  await expect(todays.getByText("Przełączenie modułu")).toHaveCount(0);
  const signIn = todays.getByRole("listitem").filter({ hasText: "Logowanie" }).first();
  await expect(signIn.getByText("Kto: Mama")).toBeVisible();
  await expect(signIn.getByText("Powodzenie")).toBeVisible();
  await expect(signIn.getByText(/^IP: /)).toBeVisible();
});

test("a member sees their own sign-ins at Account › Sign-in history", async ({ browser }) => {
  const { page: member, credentials } = await signedInMember(browser, "child");
  await member.setViewportSize({ width: 360, height: 780 });

  // The set-up signed the member in. They sign out, then try a wrong password and the right one:
  // all three are the member's own.
  const signedOut = await member.request.delete("/api/v1/session", { headers: apiHeaders });
  expect(signedOut.status(), "signing the member out").toBe(200);
  const wrong = await member.request.post("/api/v1/session", {
    headers: apiHeaders,
    data: { username: credentials.username, password: "not the password at all" },
  });
  expect(wrong.status(), "a wrong password").toBe(401);
  const right = await member.request.post("/api/v1/session", {
    headers: apiHeaders,
    data: credentials,
  });
  expect(right.status(), "signing the member in").toBe(200);

  await member.goto("/");
  await member.getByRole("button", { name: /^Konto: / }).click();
  await member.getByRole("menuitem", { name: "Historia logowania" }).click();
  await expect(member.getByRole("heading", { name: "Konto", level: 1 })).toBeVisible();
  await expect(
    member
      .getByRole("navigation", { name: "Sekcje konta" })
      .getByRole("link", { name: "Historia logowania" }),
  ).toHaveAttribute("aria-current", "page");

  const todays = member.getByRole("region", { name: "Dziś" });
  const items = todays.getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0).getByText("Logowanie", { exact: true })).toBeVisible();
  await expect(items.nth(0).getByText("Powodzenie")).toBeVisible();
  await expect(items.nth(1).getByText("Nieudane logowanie")).toBeVisible();
  await expect(items.nth(1).getByText("Niepowodzenie")).toBeVisible();
  await expect(items.nth(2).getByText("Wylogowanie")).toBeVisible();
  await expect(member.getByText(/^Kto: /)).toHaveCount(0);
  await expectTouchFriendly(member);
});
