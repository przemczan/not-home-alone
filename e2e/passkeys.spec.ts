import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { newDevice, signedInFamily, signedInMember } from "./support/family.ts";
import { apiHeaders, ORIGIN, printAdminResetLink } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { addVirtualAuthenticator, type VirtualAuthenticator } from "./support/passkey.ts";
import { enterCode, readSetupKey, saveRecoveryCodes } from "./support/second-factor.ts";
import { nextTotpCode } from "./support/totp.ts";

// Each test gives its own new member a virtual authenticator (e2e/support/passkey.ts), so the
// first admin, whom the other tests sign in as, is left as it was.

/** Opens Account › Sign-in methods from the avatar menu. */
async function openSignInMethods(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: `Konto: ${displayName}` }).click();
  await page.getByRole("menuitem", { name: "Metody logowania" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/account/sign-in-methods`);
  // The Account tab's title is "Konto"; the tab says which one is open.
  await expect(page.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Sekcje konta" })
      .getByRole("link", { name: "Metody logowania" }),
  ).toHaveAttribute("aria-current", "page");
}

async function signOut(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: `Konto: ${displayName}` }).click();
  await page.getByRole("menuitem", { name: "Wyloguj się" }).click();
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
}

/** Fills the sign-in page's password step and submits it. */
async function enterPassword(page: Page, username: string, password: string): Promise<void> {
  await page.getByLabel("Nazwa użytkownika").fill(username);
  await page.getByLabel("Hasło", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
}

/** Signs in from the sign-in page with a passkey alone, and lands on the home page. */
async function signInWithPasskey(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: "Zaloguj się kluczem dostępu" }).click();
  await expect(page.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();
  await expect(page).toHaveURL(`${ORIGIN}/`);
}

/** Adds a passkey under a name in Account › Sign-in methods, which must be open. */
async function addPasskey(page: Page, name: string): Promise<void> {
  const section = page.getByRole("region", { name: "Klucze dostępu" });
  await section.getByRole("button", { name: "Dodaj klucz dostępu" }).click();
  const dialog = page.getByRole("dialog", { name: "Dodaj klucz dostępu" });
  const nameField = dialog.getByLabel("Nazwa", { exact: true });
  await expect(nameField).toHaveValue("Klucz dostępu");
  await nameField.fill(name);
  await expectTouchFriendly(page);
  await dialog.getByRole("button", { name: "Utwórz klucz dostępu" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    section.getByRole("list", { name: "Klucze dostępu" }).getByRole("listitem").filter({
      hasText: name,
    }),
  ).toHaveCount(1);
}

/**
 * A Child a Parent adds, who sets up with a passkey from their set-up link on a device of their
 * own, which signs them in: they have no password.
 */
async function childSetUpWithPasskey(browser: Browser): Promise<{
  readonly page: Page;
  readonly displayName: string;
  readonly authenticator: VirtualAuthenticator;
}> {
  const { page: parent } = await signedInMember(browser, "parent");
  const username = `child-${randomUUID().slice(0, 8)}`;
  const displayName = `Dziecko ${username.slice(-8)}`;
  let setupLink: string;
  try {
    const added = await parent.request.post("/api/v1/members", {
      headers: apiHeaders,
      data: { username, displayName, role: "child" },
    });
    expect(added.status(), "adding a Child").toBe(201);
    setupLink = setupLinkOf(await added.json());
  } finally {
    await parent.context().close();
  }

  const page = await (await newDevice(browser)).newPage();
  const authenticator = await addVirtualAuthenticator(page);
  await page.goto(setupLink);
  await expect(page.getByRole("heading", { name: `Witaj, ${displayName}` })).toBeVisible();
  // A password is the choice until the member picks a passkey, whose own button sets it.
  await expect(page.getByLabel("Hasło", { exact: true })).toBeVisible();
  await page
    .getByRole("radiogroup", { name: "Jak będziesz się logować" })
    .getByRole("radio", { name: "Ustaw klucz dostępu" })
    .check();
  await expect(page.getByLabel("Hasło", { exact: true })).toHaveCount(0);
  await expectTouchFriendly(page);
  await page.getByRole("button", { name: "Ustaw klucz dostępu" }).click();
  await expect(page.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  expect(await authenticator.credentials()).toHaveLength(1);
  return { page, displayName, authenticator };
}

test("a member adds a passkey, signs in with it alone, renames it and removes it", async ({
  browser,
}) => {
  const { page, credentials } = await signedInMember(browser, "parent");
  const { username } = credentials;
  const authenticator = await addVirtualAuthenticator(page);
  const passkeys = page
    .getByRole("region", { name: "Klucze dostępu" })
    .getByRole("list", { name: "Klucze dostępu" });
  try {
    await test.step("the member adds a passkey in Account › Sign-in methods", async () => {
      await page.goto("/");
      await openSignInMethods(page, username);
      await expectTouchFriendly(page);
      await addPasskey(page, "Laptop");
      expect(await authenticator.credentials()).toHaveLength(1);
      // Anyone's but an admin's passkey is a sign-in method only, and brings no recovery codes.
      await expect(page.getByRole("list", { name: "Twoje kody odzyskiwania" })).toHaveCount(0);
      await expectTouchFriendly(page);
    });

    await test.step("signed out, the passkey alone signs in, with no password and no second step", async () => {
      await signOut(page, username);
      await expect(page.getByRole("button", { name: "Zaloguj się kluczem dostępu" })).toBeVisible();
      await expectTouchFriendly(page);
      await signInWithPasskey(page, username);
    });

    await test.step("the member renames the passkey", async () => {
      await openSignInMethods(page, username);
      await passkeys.getByRole("button", { name: "Zmień nazwę: Laptop" }).click();
      const dialog = page.getByRole("dialog", { name: "Zmień nazwę klucza dostępu" });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel("Nazwa", { exact: true }).fill("Komputer");
      await dialog.getByRole("button", { name: "Zapisz nazwę" }).click();
      await expect(dialog).toBeHidden();
      await expect(passkeys.getByRole("listitem")).toHaveCount(1);
      await expect(passkeys.getByRole("listitem")).toContainText("Komputer");
    });

    await test.step("once removed, the passkey no longer signs in", async () => {
      await passkeys.getByRole("button", { name: "Usuń Komputer" }).click();
      const dialog = page.getByRole("dialog", { name: "Usunąć Komputer?" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Usuń", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(passkeys).toHaveCount(0);

      // The device still holds it, but the server no longer knows it.
      await signOut(page, username);
      await page.getByRole("button", { name: "Zaloguj się kluczem dostępu" }).click();
      await expect(
        page.getByText(
          "Ten klucz dostępu Cię nie zalogował. Użyj innego albo zaloguj się nazwą użytkownika i hasłem.",
        ),
      ).toBeVisible();
      await enterPassword(page, username, credentials.password);
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
    });
  } finally {
    await page.context().close();
  }
});

test("a Child sets up with a passkey from their set-up link, and signs in with it", async ({
  browser,
}) => {
  const { page, displayName } = await childSetUpWithPasskey(browser);
  try {
    await openSignInMethods(page, displayName);
    await expect(
      page
        .getByRole("region", { name: "Klucze dostępu" })
        .getByRole("list", { name: "Klucze dostępu" })
        .getByRole("listitem"),
    ).toHaveCount(1);

    await signOut(page, displayName);
    await signInWithPasskey(page, displayName);
  } finally {
    await page.context().close();
  }
});

test("a member whose only way of signing in is a passkey can't remove it", async ({ browser }) => {
  const { page, displayName } = await childSetUpWithPasskey(browser);
  try {
    await openSignInMethods(page, displayName);
    const section = page.getByRole("region", { name: "Klucze dostępu" });
    const onlyMethod =
      "Ten klucz dostępu to Twój jedyny sposób logowania, więc nie można go usunąć. Najpierw ustaw hasło albo dodaj inny klucz dostępu.";
    await expect(section.getByRole("button", { name: "Usuń Passkey" })).toBeDisabled();
    await expect(section.getByRole("button", { name: "Usuń Passkey" })).toHaveAccessibleDescription(
      onlyMethod,
    );
    // Said under the list too, besides the button's tooltip.
    await expect(section.getByText(onlyMethod).filter({ visible: true })).toBeVisible();
    await expectTouchFriendly(page);

    // The server refuses it too, should the page not have known.
    const methods: unknown = await (
      await page.request.get("/api/v1/account/sign-in-methods")
    ).json();
    const removed = await page.request.delete(
      `/api/v1/account/second-factors/${onlyPasskeyIdOf(methods)}`,
      { headers: apiHeaders },
    );
    expect(removed.status(), "removing the member's only passkey").toBe(409);
    expect(await removed.json()).toMatchObject({ type: "/problems/last-sign-in-method" });
    await page.reload();
    await expect(
      section.getByRole("list", { name: "Klucze dostępu" }).getByRole("listitem"),
    ).toHaveCount(1);
  } finally {
    await page.context().close();
  }
});

test("a reset admin enrols a passkey as their second step, which proves their password's sign-in", async ({
  browser,
}) => {
  // Another admin than the first, whom every other test signs in as.
  const { page: lockedOut, credentials } = await signedInMember(browser, "parent");
  const { username } = credentials;
  await lockedOut.context().close();
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  try {
    const members: unknown = await (await admin.request.get("/api/v1/members")).json();
    const marked = await admin.request.put(`/api/v1/members/${idOf(members, username)}/admin`, {
      headers: apiHeaders,
      data: { isAdmin: true },
    });
    expect(marked.status(), "marking the Parent admin").toBe(200);
  } finally {
    await admin.context().close();
  }
  const resetLink = printAdminResetLink(username);

  const page = await (await newDevice(browser)).newPage();
  const authenticator = await addVirtualAuthenticator(page);
  const password = `e2e ${randomUUID()}`;
  try {
    await test.step("the reset link sets a new password and a passkey as the second step", async () => {
      await page.goto(resetLink);
      await expect(page.getByRole("heading", { name: "Ustaw nowe hasło" })).toBeVisible();
      await page.getByLabel("Hasło", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Dalej" }).click();

      await expect(page.getByText("Krok 2 z 2 · Twój drugi krok")).toBeVisible();
      await page
        .getByRole("radiogroup", { name: "Twój drugi krok" })
        .getByRole("radio", { name: "Klucz dostępu" })
        .check();
      await expect(page.getByRole("heading", { name: "Dodaj klucz dostępu" })).toBeVisible();
      await expect(page.getByRole("img", { name: /^Kod QR/ })).toHaveCount(0);
      await expectTouchFriendly(page);
      await page.getByRole("button", { name: "Ustaw hasło" }).click();

      // An admin's first second factor brings their recovery codes.
      await saveRecoveryCodes(page, "Dalej");
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
      expect(await authenticator.credentials()).toHaveLength(1);
    });

    await test.step("after the password, signing in asks for the passkey", async () => {
      await signOut(page, username);
      await enterPassword(page, username, password);
      await expect(page.getByRole("heading", { name: "Potwierdź, że to Ty" })).toBeVisible();
      await expectTouchFriendly(page);
      await page.getByRole("button", { name: "Użyj klucza dostępu" }).click();
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
      await expect(page).toHaveURL(`${ORIGIN}/`);
    });

    await test.step("the passkey alone signs the admin in, with no second step", async () => {
      await signOut(page, username);
      await signInWithPasskey(page, username);
    });
  } finally {
    await page.context().close();
  }
});

test("a passkey proves the second step after the password, for a member with an authenticator app", async ({
  browser,
}) => {
  const { page, credentials } = await signedInMember(browser, "parent");
  const { username, password } = credentials;
  await addVirtualAuthenticator(page);
  try {
    await test.step("the member adds a passkey, then an authenticator app", async () => {
      await page.goto("/");
      await openSignInMethods(page, username);
      await addPasskey(page, "Telefon");
      await page.getByRole("button", { name: "Dodaj aplikację", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Dodaj aplikację uwierzytelniającą" });
      const setupKey = await readSetupKey(dialog, "Nie możesz zeskanować? Wpisz ten klucz");
      const { code } = await nextTotpCode(setupKey, null);
      await enterCode(dialog, "Wpisz kod, który pokazuje", code);
      await dialog.getByRole("button", { name: "Dodaj aplikację", exact: true }).click();
      await saveRecoveryCodes(page, "Gotowe");
    });

    await test.step("after the password, the passkey answers the code step", async () => {
      await signOut(page, username);
      await enterPassword(page, username, password);
      await expect(page.getByRole("heading", { name: "Wpisz kod" })).toBeVisible();
      await page.getByRole("button", { name: "Użyj klucza dostępu" }).click();
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
      await expect(page).toHaveURL(`${ORIGIN}/`);
    });

    await test.step("the passkey alone still signs in, with no second step", async () => {
      await signOut(page, username);
      await signInWithPasskey(page, username);
    });
  } finally {
    await page.context().close();
  }
});

/** The set-up link in an added member's answer. */
function setupLinkOf(answer: unknown): string {
  if (
    typeof answer === "object" &&
    answer !== null &&
    "setupLink" in answer &&
    typeof answer.setupLink === "object" &&
    answer.setupLink !== null &&
    "url" in answer.setupLink &&
    typeof answer.setupLink.url === "string"
  ) {
    return answer.setupLink.url;
  }
  throw new Error("The added member's answer has no set-up link");
}

/** The id of the one passkey in the answer to reading the member's sign-in methods. */
function onlyPasskeyIdOf(answer: unknown): string {
  if (typeof answer === "object" && answer !== null && "methods" in answer) {
    const methods: unknown = answer.methods;
    if (Array.isArray(methods) && methods.length === 1) {
      const [method] = methods as unknown[];
      if (
        typeof method === "object" &&
        method !== null &&
        "kind" in method &&
        method.kind === "passkey" &&
        "passkey" in method &&
        typeof method.passkey === "object" &&
        method.passkey !== null &&
        "id" in method.passkey &&
        typeof method.passkey.id === "string"
      ) {
        return method.passkey.id;
      }
    }
  }
  throw new Error("The member's only way of signing in is not a passkey");
}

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
  throw new Error(`No member ${username}`);
}
