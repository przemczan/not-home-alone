import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { newDevice, signedInFamily, signedInMember } from "./support/family.ts";
import { apiHeaders, FAMILY_NAME, ORIGIN, printAdminResetLink } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { familyHeader, goTo } from "./support/navigation.ts";
import { enterCode, readSetupKey, saveRecoveryCodes } from "./support/second-factor.ts";
import { nextTotpCode } from "./support/totp.ts";

// Renaming the family changes every page's header on the shared instance, so this file runs in a
// project of its own (the `family` project in playwright.config.ts) and gives the name back.

async function openSettingsSection(admin: Page, section: string): Promise<void> {
  await admin.goto("/");
  await goTo(admin, "Ustawienia");
  await admin
    .getByRole("navigation", { name: "Sekcje ustawień" })
    .getByRole("link", { name: section })
    .click();
}

async function saveFamilyName(admin: Page, name: string): Promise<void> {
  await admin.getByLabel("Nazwa rodziny").fill(name);
  await admin.getByRole("button", { name: "Zapisz zmiany" }).click();
  const saved = admin.getByText("Zapisano ustawienia rodziny.");
  await expect(saved).toBeVisible();
  // Dismissed, so the toast of the next save stands alone.
  await admin.getByRole("button", { name: "Dismiss" }).click();
  await expect(saved).toBeHidden();
}

test("an admin renames the family in Settings › Family, and the header shows the new name", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  await openSettingsSection(admin, "Rodzina");
  await expect(admin.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeVisible();
  await expect(admin.getByLabel("Nazwa rodziny")).toHaveValue(FAMILY_NAME);
  await expect(admin.getByLabel("Strefa czasowa", { exact: true })).not.toHaveValue("");
  await expectTouchFriendly(admin);

  try {
    await saveFamilyName(admin, "Nowakowie");
    await expect(familyHeader(admin)).toContainText("Nowakowie");
  } finally {
    await saveFamilyName(admin, FAMILY_NAME);
  }
  await expect(familyHeader(admin)).toContainText(FAMILY_NAME);
});

test("`pnpm reset-admin` signs a locked-out admin out, and its link sets a new password", async ({
  browser,
}) => {
  // Another admin than the first, whom every other test signs in as.
  const { page: lockedOut, credentials } = await signedInMember(browser, "parent");
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const members: unknown = await (await admin.request.get("/api/v1/members")).json();
  const memberId = idOf(members, credentials.username);
  const marked = await admin.request.put(`/api/v1/members/${memberId}/admin`, {
    headers: apiHeaders,
    data: { isAdmin: true },
  });
  expect(marked.status(), "marking the Parent admin").toBe(200);

  await lockedOut.goto("/");
  await expect(
    lockedOut.getByRole("button", { name: `Konto: ${credentials.username}` }),
  ).toBeVisible();

  const resetLink = printAdminResetLink(credentials.username);
  expect(resetLink).toMatch(/^http:\/\/localhost:8471\/setup#[\w-]{43}$/);

  await test.step("the admin's old session is signed out", async () => {
    await lockedOut.reload();
    await expect(lockedOut.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  });

  await test.step("the link sets a new password and an authenticator app, and signs the admin in", async () => {
    const deviceContext = await newDevice(browser);
    const device = await deviceContext.newPage();
    await device.goto(resetLink);
    await expect(device.getByRole("heading", { name: "Ustaw nowe hasło" })).toBeVisible();
    await expect(device).toHaveURL(`${ORIGIN}/setup`);
    await expectTouchFriendly(device);
    await expect(device.getByText("Krok 1 z 2 · Twoje hasło")).toBeVisible();
    await device.getByLabel("Hasło", { exact: true }).fill(`e2e ${randomUUID()}`);
    await device.getByRole("button", { name: "Dalej" }).click();
    await expect(
      device.getByRole("heading", { name: "Dodaj aplikację uwierzytelniającą" }),
    ).toBeVisible();
    const { code } = await nextTotpCode(await readSetupKey(device), null);
    await enterCode(device, "Kod z aplikacji", code);
    await device.getByRole("button", { name: "Ustaw hasło" }).click();
    await saveRecoveryCodes(device, "Dalej");
    await expect(
      device.getByRole("button", { name: `Konto: ${credentials.username}` }),
    ).toBeVisible();
    await deviceContext.close();
  });

  await test.step("the audit log shows the reset and the link's use", async () => {
    await openSettingsSection(admin, "Dziennik zdarzeń");
    await expect(admin.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeVisible();
    const todays = admin.getByRole("region", { name: "Dziś" });

    await admin.getByLabel("Zdarzenie").selectOption({ label: "Reset administratora" });
    const reset = todays
      .getByRole("listitem")
      .filter({ hasText: `Dotyczy: ${credentials.username}` });
    await expect(reset).toHaveCount(1);
    await expect(reset.getByText("Kto: Polecenie serwera")).toBeVisible();
    await expect(reset.getByText("Zresetowano: hasło.")).toBeVisible();
    await expect(reset.getByText("Zakończono 1 sesję.")).toBeVisible();

    await admin.getByLabel("Zdarzenie").selectOption({ label: "Użycie linku konfiguracyjnego" });
    await expect(
      todays
        .getByRole("listitem")
        .filter({ hasText: "Dla administratora zresetowanego na serwerze." })
        .first(),
    ).toBeVisible();
  });

  await lockedOut.context().close();
  await admin.context().close();
});

/** The id of the member with this username, in the answer to listing the family's members. */
function idOf(answer: unknown, username: string): string {
  if (typeof answer === "object" && answer !== null && "members" in answer) {
    const members: unknown = answer.members;
    if (Array.isArray(members)) {
      for (const member of members as unknown[]) {
        if (
          typeof member === "object" &&
          member !== null &&
          "username" in member &&
          member.username === username &&
          "id" in member &&
          typeof member.id === "string"
        ) {
          return member.id;
        }
      }
    }
  }
  throw new Error(`No member ${username} in the family's members`);
}
