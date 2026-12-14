import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { newDevice, signedInFamily, signedInMember } from "./support/family.ts";
import { apiHeaders, ORIGIN, withFirstAdmin } from "./support/instance.ts";
import {
  MOCK_OIDC_CLIENT_ID,
  MOCK_OIDC_CLIENT_SECRET,
  mockOidcIssuer,
} from "./support/mock-oidc-provider.ts";
import { enterCode } from "./support/second-factor.ts";
import { nextTotpCode } from "./support/totp.ts";

// SSO sign-in with a generic OpenID Connect provider: e2e/support/mock-oidc-provider.ts, on
// loopback, where the tester types the subject the provider vouches for. An enabled provider puts
// its button on every sign-in, join and confirm page of the shared instance, so this file runs in
// a project of its own, after every other (the `sso` project in playwright.config.ts), and leaves
// the provider disabled: a provider with linked sign-ins can't be removed.
//
// The tests build on each other, in order: the provider the first adds, the member the second
// makes. Each run, a retry too, adds a provider of its own, with a fresh issuer and name.

test.describe.configure({ mode: "serial" });

const run = randomUUID().slice(0, 8);
const PROVIDER_NAME = `Rodzinne konto ${run}`;
const ISSUER = mockOidcIssuer(`e2e-${run}`);

/** The provider the admin added, by its id; known once the first test has run. */
let providerId: string | undefined;

/** The member who joined with the provider, whose only way of signing in it is. */
let joined: { readonly id: string; readonly displayName: string } | undefined;

const SIGN_IN_FAILED =
  "Nie udało się zalogować przez tego dostawcę. Użyj logowania połączonego z Twoim kontem albo nazwy użytkownika i hasła.";

/** At the mock provider's page, signs in as the subject, which sends the browser back. */
async function signInAtProvider(page: Page, subject: string): Promise<void> {
  await expect(page).toHaveURL((url) => url.href.startsWith(`${ISSUER}/authorize?`));
  await expect(page.getByRole("heading", { name: "Mock OpenID provider" })).toBeVisible();
  await page.getByLabel("Subject").fill(subject);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL((url) => url.origin === ORIGIN);
}

async function signOut(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: `Konto: ${displayName}` }).click();
  await page.getByRole("menuitem", { name: "Wyloguj się" }).click();
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
}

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

/** Opens Account › Sign-in methods. */
async function openSignInMethods(page: Page): Promise<void> {
  await page.goto("/account/sign-in-methods");
  await expect(page.getByRole("heading", { level: 1, name: "Metody logowania" })).toBeVisible();
}

/** Links the provider on Account › Sign-in methods, as the subject. */
async function linkProvider(page: Page, subject: string): Promise<void> {
  await openSignInMethods(page);
  await page.getByRole("button", { name: `Połącz ${PROVIDER_NAME}` }).click();
  await signInAtProvider(page, subject);
  await expect(page).toHaveURL(`${ORIGIN}/account/sign-in-methods`);
  await expect(page.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` })).toBeEnabled();
}

/** The sign-in page, on a device of its own, with the enabled providers loaded. */
async function signInPage(browser: Browser): Promise<Page> {
  const page = await (await newDevice(browser)).newPage();
  const providers = page.waitForResponse(`${ORIGIN}/api/v1/sso/providers`);
  await page.goto("/sign-in");
  await providers;
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  return page;
}

/** A property of a JSON answer, or undefined. */
function propertyOf(value: unknown, ...path: readonly string[]): unknown {
  let found: unknown = value;
  for (const key of path) {
    if (typeof found !== "object" || found === null) return undefined;
    found = new Map(Object.entries(found)).get(key);
  }
  return found;
}

function textOf(value: unknown, ...path: readonly string[]): string {
  const found = propertyOf(value, ...path);
  if (typeof found !== "string") throw new Error(`No text at ${path.join(".")}`);
  return found;
}

/** The signed-in session of the page's browser context. */
async function sessionOf(page: Page): Promise<unknown> {
  const answer = await page.request.get("/api/v1/session");
  expect(answer.status()).toBe(200);
  const session: unknown = await answer.json();
  expect(session).toMatchObject({ signedIn: true });
  return session;
}

/** An invitation the first admin makes, signed in on the page; answers its link. */
async function invitationLink(admin: Page): Promise<string> {
  const created = await admin.request.post("/api/v1/invitations", {
    headers: apiHeaders,
    data: { role: "child", lifetimeInDays: 1 },
  });
  expect(created.status(), "making an invitation").toBe(201);
  return textOf(await created.json(), "url");
}

test.afterAll(async ({ browser }) => {
  // Whatever happened, the other projects' pages are left without the provider's button.
  if (providerId === undefined) return;
  const id = providerId;
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  try {
    const settings: unknown = await (
      await admin.request.get("/api/v1/settings/sso-providers")
    ).json();
    const providers = propertyOf(settings, "providers");
    const provider: unknown = Array.isArray(providers)
      ? providers.find((each: unknown) => propertyOf(each, "id") === id)
      : undefined;
    if (provider === undefined) return;
    if (propertyOf(provider, "linkCount") === 0) {
      const removed = await admin.request.delete(`/api/v1/settings/sso-providers/${id}`, {
        headers: apiHeaders,
      });
      expect(removed.status(), "removing the provider").toBe(204);
    } else if (propertyOf(provider, "enabled") === true) {
      const disabled = await admin.request.put(`/api/v1/settings/sso-providers/${id}`, {
        headers: apiHeaders,
        data: {
          name: textOf(provider, "name"),
          clientId: textOf(provider, "clientId"),
          enabled: false,
        },
      });
      expect(disabled.status(), "disabling the provider").toBe(200);
    }
  } finally {
    await admin.context().close();
  }
});

test("an admin adds a generic OpenID Connect provider in Settings › Sign-in", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  try {
    await admin.goto("/settings/sign-in");
    const providers = admin.getByRole("region", { name: "Dostawcy" });
    await expect(providers).toBeVisible();
    await providers.getByRole("button", { name: "Dodaj dostawcę" }).click();

    const dialog = admin.getByRole("dialog", { name: "Dodaj dostawcę" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Rodzaj").selectOption("oidc");
    // The redirect URI to register with the provider is known before the provider is saved.
    const redirectUri = dialog.getByRole("group", { name: "Adres przekierowania" }).locator("code");
    await expect(redirectUri).toHaveText(new RegExp(`^${ORIGIN}/api/v1/sso/[\\w-]+/callback$`));
    const shownRedirectUri = (await redirectUri.textContent()) ?? "";
    await dialog.getByLabel("Nazwa", { exact: true }).fill(PROVIDER_NAME);
    await dialog.getByLabel("Wystawca").fill(ISSUER);
    await dialog.getByLabel("Identyfikator klienta").fill(MOCK_OIDC_CLIENT_ID);
    await dialog.getByLabel("Sekret klienta", { exact: true }).fill(MOCK_OIDC_CLIENT_SECRET);
    await expect(dialog.getByRole("switch", { name: "Włączony" })).toBeChecked();
    await dialog.getByRole("button", { name: "Dodaj dostawcę" }).click();
    await expect(admin.getByText("Dodano dostawcę")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(providers.getByRole("switch", { name: `Włącz ${PROVIDER_NAME}` })).toBeChecked();

    providerId = shownRedirectUri.split("/").at(-2);
    const settings = await admin.request.get("/api/v1/settings/sso-providers");
    expect(await settings.json()).toMatchObject({
      providers: expect.arrayContaining([
        expect.objectContaining({
          id: providerId,
          kind: "oidc",
          name: PROVIDER_NAME,
          issuer: ISSUER,
          clientId: MOCK_OIDC_CLIENT_ID,
          clientSecretSet: true,
          enabled: true,
          redirectUri: shownRedirectUri,
        }),
      ]),
    });

    // Signed out, the sign-in page offers it.
    const signIn = await signInPage(browser);
    await expect(
      signIn.getByRole("button", { name: `Zaloguj się przez ${PROVIDER_NAME}` }),
    ).toBeVisible();
    await signIn.context().close();
  } finally {
    await admin.context().close();
  }
});

test("an invitee joins with the provider, with the invitation's role, and can't unlink their only sign-in", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const link = await invitationLink(admin);
  await admin.context().close();

  const invitee = await (await newDevice(browser)).newPage();
  const username = `sso-${run}`;
  const displayName = `Dołączony ${run}`;
  const subject = `joined-${run}`;
  try {
    await test.step("the invitee joins with the provider, typing no password", async () => {
      await invitee.goto(link);
      await expect(invitee.getByRole("heading", { name: "Dołącz do rodziny" })).toBeVisible();
      await invitee.getByLabel("Nazwa użytkownika").fill(username);
      await invitee.getByLabel("Nazwa wyświetlana").fill(displayName);
      await invitee.getByRole("button", { name: `Dołącz przez ${PROVIDER_NAME}` }).click();
      await signInAtProvider(invitee, subject);
      await expect(invitee).toHaveURL(`${ORIGIN}/`);
      await expect(invitee.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();
      const session = await sessionOf(invitee);
      expect(session).toMatchObject({ member: { username, displayName, role: "child" } });
      joined = { id: textOf(session, "member", "id"), displayName };
    });

    await test.step("their only sign-in can't be unlinked", async () => {
      await openSignInMethods(invitee);
      await expect(invitee.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` })).toBeDisabled();
      await expect(
        invitee.getByText(
          "To Twój jedyny sposób logowania, więc nie można go odłączyć. Najpierw ustaw hasło albo połącz inne logowanie.",
        ),
      ).toBeVisible();

      // Nor does the server unlink it.
      const methods = propertyOf(
        await (await invitee.request.get("/api/v1/account/sign-in-methods")).json(),
        "methods",
      );
      expect(methods).toHaveLength(1);
      const linkId = textOf(Array.isArray(methods) ? methods[0] : undefined, "link", "id");
      const refused = await invitee.request.delete(`/api/v1/account/sso-links/${linkId}`, {
        headers: apiHeaders,
      });
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toMatchObject({ type: "/problems/last-sign-in-method" });
    });

    await test.step("without a password, they confirm it's them with the provider", async () => {
      const before = textOf(await sessionOf(invitee), "recentSignInUntil");
      // The server is made to ask for a recent sign-in, as it does once the sign-in has aged.
      await invitee.route(
        "**/api/v1/account/second-factors/totp/start",
        (route) =>
          route.fulfill({
            status: 403,
            contentType: "application/problem+json",
            json: {
              type: "/problems/recent-sign-in-required",
              title: "Recent sign-in required",
              status: 403,
            },
          }),
        { times: 1 },
      );
      await invitee.getByRole("button", { name: "Dodaj aplikację uwierzytelniającą" }).click();
      const confirm = invitee.getByRole("dialog", { name: "Potwierdź, że to Ty" });
      await expect(confirm).toBeVisible();
      await expect(confirm.getByLabel("Hasło", { exact: true })).toHaveCount(0);
      await confirm.getByRole("button", { name: `Potwierdź przez ${PROVIDER_NAME}` }).click();
      await signInAtProvider(invitee, subject);
      await expect(invitee).toHaveURL(`${ORIGIN}/account/sign-in-methods`);
      await expect(
        invitee.getByRole("heading", { level: 1, name: "Metody logowania" }),
      ).toBeVisible();
      const after = textOf(await sessionOf(invitee), "recentSignInUntil");
      expect(Date.parse(after)).toBeGreaterThan(Date.parse(before));
    });
  } finally {
    await invitee.context().close();
  }
});

test("a Parent links the provider in Account › Sign-in methods and signs in with it", async ({
  browser,
}) => {
  const { page, credentials } = await signedInMember(browser, "parent");
  const { username } = credentials;
  const subject = `parent-${run}`;
  try {
    await page.goto("/");
    await linkProvider(page, subject);
    await expect(page.getByText(PROVIDER_NAME).first()).toBeVisible();

    // Linked already, the same identity can't be linked to another member.
    const { page: other } = await signedInMember(browser, "parent");
    await openSignInMethods(other);
    await other.getByRole("button", { name: `Połącz ${PROVIDER_NAME}` }).click();
    await signInAtProvider(other, subject);
    await expect(other).toHaveURL(`${ORIGIN}/account/sign-in-methods`);
    await expect(
      other.getByText(
        "To konto jest już połączone z kimś z rodziny, więc nie można go połączyć z Twoim.",
      ),
    ).toBeVisible();
    await other.context().close();

    await signOut(page, username);
    await page.getByRole("button", { name: `Zaloguj się przez ${PROVIDER_NAME}` }).click();
    await signInAtProvider(page, subject);
    await expect(page).toHaveURL(`${ORIGIN}/`);
    await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
  } finally {
    await page.context().close();
  }
});

test("an identity no member has linked is refused, as there is no sign-up", async ({ browser }) => {
  const page = await signInPage(browser);
  try {
    await page.getByRole("button", { name: `Zaloguj się przez ${PROVIDER_NAME}` }).click();
    // An email the provider vouches for matches no one either: only (issuer, subject) does.
    await expect(page).toHaveURL((url) => url.href.startsWith(`${ISSUER}/authorize?`));
    await page.getByLabel("Email").fill(`stranger-${run}@example.com`);
    await signInAtProvider(page, `stranger-${run}`);
    await expect(page).toHaveURL(`${ORIGIN}/sign-in`);
    await expect(page.getByText(SIGN_IN_FAILED)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Konto: / })).toHaveCount(0);
  } finally {
    await page.context().close();
  }
});

test("an admin's sign-in with the provider still asks for their authenticator app's code", async ({
  browser,
}) => {
  test.slow();
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const displayName = textOf(await sessionOf(admin), "member", "displayName");
  const subject = `admin-${run}`;
  try {
    await linkProvider(admin, subject);
    await signOut(admin, displayName);
    await admin.getByRole("button", { name: `Zaloguj się przez ${PROVIDER_NAME}` }).click();
    await signInAtProvider(admin, subject);
    await expect(admin).toHaveURL(`${ORIGIN}/sign-in`);
    await expect(admin.getByRole("heading", { name: "Wpisz kod" })).toBeVisible();
    await withFirstAdmin(async (firstAdmin) => {
      const { code, step } = await nextTotpCode(firstAdmin.setupKey, firstAdmin.lastUsedStep);
      await enterCode(admin, "Kod uwierzytelniający", code);
      await admin.getByRole("button", { name: "Sprawdź" }).click();
      await expect(admin.getByRole("button", { name: `Konto: ${displayName}` })).toBeVisible();
      return { admin: { ...firstAdmin, lastUsedStep: step }, result: undefined };
    });

    // The first admin, whom every other test signs in as, is left as they were.
    await openSignInMethods(admin);
    await admin.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` }).click();
    const dialog = admin.getByRole("dialog", { name: `Odłączyć ${PROVIDER_NAME}?` });
    await dialog.getByRole("button", { name: "Odłącz", exact: true }).click();
    await expect(admin.getByText("Odłączono logowanie")).toBeVisible();
    await expect(admin.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` })).toHaveCount(0);
  } finally {
    await admin.context().close();
  }
});

test("a Parent unlinks their Child's sign-in on the Child's page, but not a Child's only one", async ({
  browser,
}) => {
  const { page: parent } = await signedInMember(browser, "parent");
  const { page: child, credentials } = await signedInMember(browser, "child");
  // The support code names a member by their username.
  const childName = credentials.username;
  try {
    await child.goto("/");
    await linkProvider(child, `child-${run}`);

    await test.step("the Parent unlinks the Child's sign-in", async () => {
      await openMemberPage(parent, childName);
      const links = parent.getByRole("list", { name: "Połączone logowania" });
      await expect(links.getByText(PROVIDER_NAME)).toBeVisible();
      await links.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` }).click();
      const dialog = parent.getByRole("dialog", {
        name: `Odłączyć ${PROVIDER_NAME} od konta: ${childName}?`,
      });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Odłącz", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(
        parent.getByText(`Odłączono ${PROVIDER_NAME} od konta: ${childName}.`),
      ).toBeVisible();
      await expect(parent.getByText(`${childName} nie ma połączonych logowań.`)).toBeVisible();

      await openSignInMethods(child);
      await expect(child.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` })).toHaveCount(0);
      await expect(child.getByRole("button", { name: `Połącz ${PROVIDER_NAME}` })).toBeVisible();
    });

    await test.step("the Child who joined with the provider keeps their only sign-in", async () => {
      if (joined === undefined) throw new Error("No member joined with the provider");
      await openMemberPage(parent, joined.displayName);
      await parent.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` }).click();
      const dialog = parent.getByRole("dialog", {
        name: `Odłączyć ${PROVIDER_NAME} od konta: ${joined.displayName}?`,
      });
      await dialog.getByRole("button", { name: "Odłącz", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(
        parent.getByText(
          `To jedyny sposób logowania tej osoby (${joined.displayName}), więc nie można go odłączyć. Najpierw ustaw hasło jednorazowe.`,
        ),
      ).toBeVisible();
      await expect(parent.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` })).toBeVisible();
    });
  } finally {
    await child.context().close();
    await parent.context().close();
  }
});

test("a disabled provider is hidden on the sign-in and join pages, and signs no one in", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  try {
    await admin.goto("/settings/sign-in");
    const providers = admin.getByRole("region", { name: "Dostawcy" });
    const enabled = providers.getByRole("switch", { name: `Włącz ${PROVIDER_NAME}` });
    await expect(enabled).toBeChecked();
    // Sign-ins are linked to it, so it can only be disabled.
    await expect(providers.getByRole("button", { name: `Usuń ${PROVIDER_NAME}` })).toBeDisabled();
    await enabled.click();
    await expect(enabled).not.toBeChecked();
    await admin.reload();
    await expect(
      providers.getByRole("switch", { name: `Włącz ${PROVIDER_NAME}` }),
    ).not.toBeChecked();

    const signIn = await signInPage(browser);
    await expect(signIn.getByRole("button", { name: /^Zaloguj się przez / })).toHaveCount(0);
    // Asked directly, the server starts no sign-in with it.
    const started = await signIn.request.post(`/api/v1/sso/${providerId ?? ""}/start`, {
      headers: apiHeaders,
      data: {},
    });
    expect(started.ok()).toBe(false);
    await signIn.context().close();

    const link = await invitationLink(admin);
    const invitee = await (await newDevice(browser)).newPage();
    const loaded = invitee.waitForResponse(`${ORIGIN}/api/v1/sso/providers`);
    await invitee.goto(link);
    await loaded;
    await expect(invitee.getByRole("heading", { name: "Dołącz do rodziny" })).toBeVisible();
    await expect(invitee.getByRole("button", { name: /^Dołącz przez / })).toHaveCount(0);
    await invitee.context().close();
  } finally {
    await admin.context().close();
  }
});
