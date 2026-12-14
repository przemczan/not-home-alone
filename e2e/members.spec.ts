import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { newDevice, signedInFamily, signedInMember } from "./support/family.ts";
import { FAMILY_NAME, ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { enterCode, readSetupKey, saveRecoveryCodes } from "./support/second-factor.ts";
import { nextTotpCode } from "./support/totp.ts";

const SIGN_IN_FAILED = "Nazwa użytkownika lub hasło są nieprawidłowe.";

/** Opens a member's page from the Members list, by their display name; answers the member's id. */
async function openMemberPage(page: Page, displayName: string): Promise<string> {
  await page.goto("/members");
  await page
    .getByRole("list", { name: "Osoby" })
    .getByRole("link", { name: new RegExp(`^${displayName}`) })
    .click();
  await expect(page).toHaveURL(new RegExp(`^${ORIGIN}/members/[^/]+$`));
  await expect(page.getByRole("heading", { level: 1, name: displayName })).toBeVisible();
  return new URL(page.url()).pathname.split("/").at(-1) ?? "";
}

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
      await admin.goto("/members");
      await expect(admin.getByRole("heading", { level: 2, name: "Zaproszenia" })).toBeVisible();
      await admin
        .getByRole("radiogroup", { name: "Dołącza jako" })
        .getByRole("radio", { name: "Rodzic" })
        .check();
      await admin
        .getByRole("radiogroup", { name: "Link działa przez" })
        .getByRole("radio", { name: "1 dzień" })
        .check();
      await admin.getByRole("button", { name: "Utwórz zaproszenie" }).click();
      const link = admin.getByRole("group", { name: "Link z zaproszeniem" }).locator("code");
      await expect(link).toHaveText(new RegExp(`^${ORIGIN}/join#[\\w-]+$`));
      invitationLink = (await link.textContent()) ?? "";
      await expect(
        admin
          .getByRole("list", { name: "Otwarte zaproszenia" })
          .getByText("Dołącza jako Rodzic")
          .first(),
      ).toBeVisible();
      await expectTouchFriendly(admin);
    });

    await test.step("the invitee joins in their own browser and is signed in", async () => {
      await invitee.goto(invitationLink);
      await expect(invitee.getByRole("heading", { name: "Dołącz do rodziny" })).toBeVisible();
      await expect(invitee.getByText("Dołączasz jako Rodzic.")).toBeVisible();
      await expect(invitee.getByText(`Rodzina: ${FAMILY_NAME}`)).toBeVisible();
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
      await expect(admin.getByText(`Nazwa użytkownika: ${username}`)).toBeVisible();
      await expectTouchFriendly(admin);
      await admin.getByRole("button", { name: "Nadaj uprawnienia administratora" }).click();
      const dialog = admin.getByRole("dialog", {
        name: `Nadać uprawnienia administratora osobie ${displayName}?`,
      });
      await expect(dialog).toBeVisible();
      await expectTouchFriendly(admin);
      await dialog.getByRole("button", { name: "Nadaj uprawnienia" }).click();
      await expect(dialog).toBeHidden();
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
      await expect(invitee.getByRole("heading", { level: 2, name: "Zaproszenia" })).toHaveCount(0);
      await invitee.getByRole("link", { name: "Dodaj klucz dostępu lub aplikację" }).click();
      await expect(invitee).toHaveURL(`${ORIGIN}/account/sign-in-methods`);
      await invitee.getByRole("button", { name: "Dodaj aplikację uwierzytelniającą" }).click();
      const { code } = await nextTotpCode(await readSetupKey(invitee), null);
      await enterCode(invitee, "Kod z aplikacji", code);
      await invitee.getByRole("button", { name: "Dodaj aplikację", exact: true }).click();
      await saveRecoveryCodes(invitee, "Gotowe");
    });

    await test.step("with the app, the new admin sees the admin's Invitations section", async () => {
      await invitee.goto("/members");
      await expect(invitee.getByRole("heading", { level: 2, name: "Zaproszenia" })).toBeVisible();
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
      await expect(parent.getByText("Jako Rodzic możesz dodać Dziecko.")).toBeVisible();
      await parent.getByLabel("Nazwa użytkownika").fill(username);
      await parent.getByLabel("Nazwa wyświetlana").fill(displayName);
      await parent.getByRole("button", { name: "Dodaj osobę" }).click();
      const link = parent.getByRole("group", { name: "Link konfiguracyjny" }).locator("code");
      await expect(link).toHaveText(new RegExp(`^${ORIGIN}/setup#`));
      setupLink = (await link.textContent()) ?? "";
    });

    await test.step("the Child sets a password from the link", async () => {
      await child.goto(setupLink);
      await expect(child.getByRole("heading", { name: `Witaj, ${displayName}` })).toBeVisible();
      await child.getByLabel("Hasło", { exact: true }).fill(`e2e ${randomUUID()}`);
      await child.getByRole("button", { name: "Ustaw hasło" }).click();
      await expect(child.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();
    });

    await test.step("the Parent sets a one-time password on the Child's page", async () => {
      await openMemberPage(parent, displayName);
      await expectTouchFriendly(parent);
      await parent.getByRole("button", { name: "Ustaw hasło jednorazowe" }).click();
      const dialog = parent.getByRole("dialog", {
        name: `Ustawić hasło jednorazowe dla: ${displayName}?`,
      });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel("Hasło jednorazowe", { exact: true }).fill(oneTimePassword);
      await expectTouchFriendly(parent);
      await dialog.getByRole("button", { name: "Ustaw hasło", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(
        parent.getByText(`Ustawiono hasło jednorazowe. Przekaż je osobiście (${displayName}).`),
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
      await expect(child.getByRole("heading", { name: "Sesje", level: 1 })).toBeVisible();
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
      await openMemberPage(parent, displayName);
      await parent.getByRole("button", { name: "Wyłącz", exact: true }).click();
      const dialog = parent.getByRole("dialog", {
        name: `Wyłączyć konto osoby ${displayName}?`,
      });
      await expect(dialog).toBeVisible();
      await expectTouchFriendly(parent);
      await dialog.getByRole("button", { name: "Wyłącz", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(parent.getByText("Wyłączone", { exact: true })).toBeVisible();
      await expect(parent.getByRole("button", { name: "Włącz", exact: true })).toBeVisible();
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
