import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { newDevice, signedInFamily, signedInMember } from "./support/family.ts";
import { FAMILY_NAME, ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { openMemberPage, openTab } from "./support/members.ts";
import { enterCode, readSetupKey, saveRecoveryCodes } from "./support/second-factor.ts";
import { nextTotpCode } from "./support/totp.ts";

const SIGN_IN_FAILED = "Nazwa użytkownika lub hasło są nieprawidłowe.";

/** Fills the sign-in page and submits it. */
async function signIn(page: Page, username: string, password: string): Promise<void> {
  await page.getByLabel("Nazwa użytkownika").fill(username);
  await page.getByLabel("Hasło", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
}

test("an admin invites a Parent, who joins from the link, then marks them admin", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const inviteeContext = await newDevice(browser);
  const invitee = await inviteeContext.newPage();
  const username = `invited-${randomUUID().slice(0, 8)}`;
  const displayName = `Zaproszony ${username.slice(-8)}`;
  try {
    let invitationLink = "";
    await test.step("the admin makes an invitation for a Parent", async () => {
      await admin.goto("/members?tab=invitations");
      await expect(admin.getByRole("tab", { name: /^Zaproszenia/ })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await admin.getByRole("button", { name: "Dodaj osobę", exact: true }).first().click();
      const dialog = admin.getByRole("dialog", { name: "Dodaj osobę" });
      await expect(dialog.getByRole("radio", { name: /^Zaproś linkiem/ })).toBeChecked();
      await dialog
        .getByRole("radiogroup", { name: "Dołącza jako" })
        .getByRole("radio", { name: "Rodzic" })
        .click();
      await dialog
        .getByRole("radiogroup", { name: "Link działa przez" })
        .getByRole("radio", { name: "1 dzień" })
        .click();
      await expectTouchFriendly(admin);
      await dialog.getByRole("button", { name: "Utwórz zaproszenie" }).click();
      const linkDialog = admin.getByRole("dialog", { name: "Link z zaproszeniem" });
      const link = linkDialog.getByRole("textbox", { name: "Link z zaproszeniem" });
      await expect(link).toHaveText(new RegExp(`^${ORIGIN}/join#[\\w-]+$`));
      invitationLink = (await link.textContent()) ?? "";
      await expect(linkDialog.getByRole("button", { name: "Kopiuj link" })).toBeVisible();
      await expectTouchFriendly(admin);
      await linkDialog.getByRole("button", { name: "Gotowe" }).click();
      await expect(linkDialog).toBeHidden();
      await expect(
        admin.getByRole("list", { name: "Zaproszenia" }).getByText("Dołącza jako Rodzic").first(),
      ).toBeVisible();
      await expectTouchFriendly(admin);
    });

    await test.step("the invitee joins in their own browser and is signed in", async () => {
      await invitee.goto(invitationLink);
      await expect(invitee.getByRole("heading", { name: "Dołącz do rodziny" })).toBeVisible();
      await expect(invitee.getByText("Dołączasz jako Rodzic.")).toBeVisible();
      await expect(invitee.getByText(FAMILY_NAME, { exact: true })).toBeVisible();
      // The token is read, then cleared from the address, so it isn't left in the history.
      await expect(invitee).toHaveURL(`${ORIGIN}/join`);
      await expectTouchFriendly(invitee);
      await invitee.getByLabel("Nazwa użytkownika").fill(username);
      await invitee.getByLabel("Nazwa wyświetlana").fill(displayName);
      await invitee.getByLabel("Hasło", { exact: true }).fill(`e2e ${randomUUID()}`);
      await invitee.getByRole("button", { name: "Dołącz" }).click();
      await expect(invitee.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();
      await expect(invitee).toHaveURL(`${ORIGIN}/`);
    });

    await test.step("the invitation works once", async () => {
      const strangerContext = await newDevice(browser);
      const stranger = await strangerContext.newPage();
      await stranger.goto(invitationLink);
      await expect(
        stranger.getByRole("heading", { name: "To zaproszenie nie działa" }),
      ).toBeVisible();
      await strangerContext.close();
    });

    await test.step("the admin marks the new Parent admin", async () => {
      await openMemberPage(admin, displayName);
      await expect(admin.getByText(`@${username}`)).toBeVisible();
      await expectTouchFriendly(admin);
      await openTab(admin, "Dostęp");
      // At once, with a toast: no dialog asks first.
      await admin.getByRole("button", { name: "Nadaj uprawnienia administratora" }).click();
      await expect(
        admin.getByText(`Nadano uprawnienia administratora osobie ${displayName}.`),
      ).toBeVisible();
      await expect(
        admin.getByRole("button", { name: "Odbierz uprawnienia administratora" }),
      ).toBeVisible();

      await admin.goto("/members");
      const row = admin
        .getByRole("list", { name: "Osoby" })
        .getByRole("listitem")
        .filter({ hasText: displayName });
      await expect(row.getByText("Administrator", { exact: true })).toBeVisible();
    });

    await test.step("the new admin acts as a Parent until they add an authenticator app", async () => {
      await invitee.goto("/members");
      await expect(invitee.getByRole("heading", { level: 1, name: "Osoby" })).toBeVisible();
      await expect(invitee.getByRole("tab", { name: /^Zaproszenia/ })).toHaveCount(0);
      await invitee.getByRole("link", { name: "Dodaj klucz dostępu lub aplikację" }).click();
      await expect(invitee).toHaveURL(`${ORIGIN}/account/sign-in-methods`);
      await invitee.getByRole("button", { name: "Dodaj aplikację", exact: true }).click();
      const dialog = invitee.getByRole("dialog", { name: "Dodaj aplikację uwierzytelniającą" });
      const setupKey = await readSetupKey(dialog, "Nie możesz zeskanować? Wpisz ten klucz");
      const { code } = await nextTotpCode(setupKey, null);
      await enterCode(dialog, "Wpisz kod, który pokazuje", code);
      await dialog.getByRole("button", { name: "Dodaj aplikację", exact: true }).click();
      await saveRecoveryCodes(invitee, "Gotowe");
    });

    await test.step("with the app, the new admin sees the Invitations tab", async () => {
      await invitee.goto("/members");
      await expect(invitee.getByRole("tab", { name: /^Zaproszenia/ })).toBeVisible();
    });
  } finally {
    await inviteeContext.close();
    await admin.context().close();
  }
});

test("a Parent gives their Child a one-time password, which the Child replaces before anything else", async ({
  browser,
}) => {
  const { page: parent } = await signedInMember(browser, "parent");
  const childContext = await newDevice(browser);
  const child = await childContext.newPage();
  const username = `child-${randomUUID().slice(0, 8)}`;
  const displayName = `Dziecko ${username.slice(-8)}`;
  const oneTimePassword = `jednorazowe ${randomUUID()}`;
  try {
    let setupLink = "";
    await test.step("the Parent adds a Child", async () => {
      await parent.goto("/members");
      await expect(parent.getByRole("tab", { name: /^Zaproszenia/ })).toHaveCount(0);
      await parent.getByRole("button", { name: "Dodaj osobę", exact: true }).first().click();
      const dialog = parent.getByRole("dialog", { name: "Dodaj osobę" });
      await expect(dialog.getByText("Jako Rodzic możesz dodać Dziecko.")).toBeVisible();
      await dialog.getByLabel("Nazwa użytkownika").fill(username);
      await dialog.getByLabel("Nazwa wyświetlana").fill(displayName);
      await expectTouchFriendly(parent);
      await dialog.getByRole("button", { name: "Dodaj osobę" }).click();
      const linkDialog = parent.getByRole("dialog", {
        name: `Link konfiguracyjny dla: ${displayName}`,
      });
      const link = linkDialog.getByRole("textbox");
      await expect(link).toHaveText(new RegExp(`^${ORIGIN}/setup#`));
      setupLink = (await link.textContent()) ?? "";
      await linkDialog.getByRole("button", { name: "Gotowe" }).click();
      await expect(linkDialog).toBeHidden();
    });

    await test.step("the Child sets a password from the link", async () => {
      await child.goto(setupLink);
      await expect(child.getByRole("heading", { name: `Witaj, ${displayName}` })).toBeVisible();
      await child.getByLabel("Hasło", { exact: true }).fill(`e2e ${randomUUID()}`);
      await child.getByRole("button", { name: "Ustaw hasło" }).click();
      await expect(child.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();
    });

    await test.step("the Parent sets a one-time password on the Child's page", async () => {
      await openMemberPage(parent, displayName, "Logowanie");
      await expectTouchFriendly(parent);
      await parent.getByRole("button", { name: "Ustaw hasło jednorazowe" }).click();
      const dialog = parent.getByRole("dialog", {
        name: `Ustaw hasło jednorazowe dla: ${displayName}`,
      });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel("Hasło jednorazowe", { exact: true }).fill(oneTimePassword);
      await expectTouchFriendly(parent);
      await dialog.getByRole("button", { name: "Ustaw hasło", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(
        parent.getByText(`Ustawiono hasło jednorazowe dla: ${displayName}. Przekaż je osobiście.`),
      ).toBeVisible();
    });

    await test.step("the Child's open session was signed out", async () => {
      await child.reload();
      await expect(child.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
      await expect(child).toHaveURL(/\/sign-in/);
    });

    await test.step("the Child signs in with it and must choose their own password", async () => {
      await child.goto("/sign-in");
      await signIn(child, username, oneTimePassword);
      await expect(child).toHaveURL(`${ORIGIN}/account/new-password`);
      await expect(child.getByRole("heading", { name: "Wybierz nowe hasło" })).toBeVisible();
      await expectTouchFriendly(child);

      // Until they have, every other page leads back here.
      for (const path of ["/", "/members", "/account/sessions"]) {
        await child.goto(path);
        await expect(child).toHaveURL(`${ORIGIN}/account/new-password`);
        await expect(child.getByRole("heading", { name: "Wybierz nowe hasło" })).toBeVisible();
      }

      // The one-time password itself isn't a new one.
      await child.getByLabel("Nowe hasło", { exact: true }).fill(oneTimePassword);
      await child.getByRole("button", { name: "Zapisz hasło" }).click();
      await expect(child.getByText("Wybierz hasło inne niż hasło jednorazowe.")).toBeVisible();

      await child.getByLabel("Nowe hasło", { exact: true }).fill(`własne ${randomUUID()}`);
      await child.getByRole("button", { name: "Zapisz hasło" }).click();
      await expect(child).toHaveURL(`${ORIGIN}/`);
      await expect(child.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();

      // Done, the other pages open again.
      await child.goto("/account/sessions");
      await expect(child.getByRole("heading", { name: "Konto", level: 1 })).toBeVisible();
    });
  } finally {
    await childContext.close();
    await parent.context().close();
  }
});

test("a Parent disables their Child, whose session ends and whose sign-in fails like an unknown username's", async ({
  browser,
}) => {
  const { page: parent } = await signedInMember(browser, "parent");
  const { page: child, credentials } = await signedInMember(browser, "child");
  // The support code names a member by their username.
  const displayName = credentials.username;
  try {
    await child.goto("/");
    await expect(child.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();

    await test.step("the Parent disables the Child on the Child's page", async () => {
      await openMemberPage(parent, displayName, "Dostęp");
      // At once, with a toast: no dialog asks first.
      await parent.getByRole("button", { name: "Wyłącz", exact: true }).click();
      await expect(parent.getByText(`Wyłączono konto osoby ${displayName}.`)).toBeVisible();
      await expect(parent.getByRole("button", { name: "Włącz", exact: true })).toBeVisible();
      await expectTouchFriendly(parent);
      await parent.goto("/members");
      const row = parent
        .getByRole("list", { name: "Osoby" })
        .getByRole("listitem")
        .filter({ hasText: displayName });
      await expect(row.getByText("Wyłączone", { exact: true })).toBeVisible();
    });

    await test.step("the Child's open session is signed out", async () => {
      await child.reload();
      await expect(child.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
      await expect(child).toHaveURL(/\/sign-in/);
    });

    await test.step("the Child's sign-in fails as an unknown username's does", async () => {
      await child.goto("/sign-in");
      await signIn(child, credentials.username, credentials.password);
      await expect(child.getByText(SIGN_IN_FAILED)).toBeVisible();
      await expect(child).toHaveURL(/\/sign-in/);

      await child.goto("/sign-in");
      await signIn(child, `nobody-${randomUUID().slice(0, 8)}`, credentials.password);
      await expect(child.getByText(SIGN_IN_FAILED)).toBeVisible();
      await expect(child).toHaveURL(/\/sign-in/);
    });
  } finally {
    await child.context().close();
    await parent.context().close();
  }
});
