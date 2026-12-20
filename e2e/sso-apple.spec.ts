import { randomUUID } from "node:crypto";
import type { Page, Request } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily, signedInMember } from "./support/family.ts";
import { apiHeaders, ORIGIN } from "./support/instance.ts";
import {
  APPLE_ISSUER,
  MOCK_APPLE_KEY_ID,
  MOCK_APPLE_ORIGIN,
  MOCK_APPLE_TEAM_ID,
} from "./support/mock-apple-provider.ts";

// Sign in with Apple against e2e/support/mock-apple-provider.ts, which the server under test asks
// instead of Apple (APPLE_SIGN_IN_ORIGIN in playwright.config.ts) and which answers with Apple's
// form_post: a page that posts the code, the state and, on a first sign-in only, the `user` field
// to the callback. The mock is at 127.0.0.1 and the app at localhost, so the post does come from
// another host; but both are plain-HTTP loopback in Chromium, so this doesn't prove how a real
// browser treats the flow's SameSite=Lax cookie across the cross-site bounce from Apple's https
// site; the server's route tests cover that redirect.
//
// The family may have one Apple provider only, and its button shows on every sign-in page of the
// shared instance, so this file runs in a project of its own, after the sso project, and unlinks
// and removes what it added.

test.describe.configure({ mode: "serial" });

const run = randomUUID().slice(0, 8);
/** The name the dialog suggests for an Apple provider. */
const PROVIDER_NAME = "Apple";
const SERVICES_ID = `com.example.nothomealone.e2e${run}`;
const SUBJECT = `001234.${run}.0042`;
const RELAY_EMAIL = `${run}@privaterelay.appleid.com`;

/** The provider the admin added; known once the first test has run. */
let providerId: string | undefined;
/** The member who linked Apple, whose link the clean-up removes. */
let linkedMemberId: string | undefined;

/** A property of a JSON answer, or undefined. */
function propertyOf(value: unknown, ...path: readonly string[]): unknown {
  let found: unknown = value;
  for (const key of path) {
    if (typeof found !== "object" || found === null) return undefined;
    found = new Map(Object.entries(found)).get(key);
  }
  return found;
}

function listOf(value: unknown, ...path: readonly string[]): readonly unknown[] {
  const found = propertyOf(value, ...path);
  return Array.isArray(found) ? found : [];
}

/** The Apple providers the family has, as Settings › Sign-in answers them. */
async function appleProviders(admin: Page): Promise<readonly unknown[]> {
  const settings: unknown = await (
    await admin.request.get("/api/v1/settings/sso-providers")
  ).json();
  return listOf(settings, "providers").filter((each) => propertyOf(each, "kind") === "apple");
}

/**
 * At the mock Apple's page, signs in as the subject, which posts the answer back to the app;
 * answers the post, to check its fields.
 */
async function signInAtApple(page: Page): Promise<Request> {
  await expect(page).toHaveURL((url) =>
    url.href.startsWith(`${MOCK_APPLE_ORIGIN}/auth/authorize?`),
  );
  await expect(page.getByRole("heading", { name: "Mock Sign in with Apple" })).toBeVisible();
  await page.getByLabel("Subject").fill(SUBJECT);
  await page.getByLabel("Email").fill(RELAY_EMAIL);
  await page.getByLabel("First name").fill("Anna");
  await page.getByLabel("Last name").fill(`Jabłońska ${run}`);
  const posted = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url() === `${ORIGIN}/api/v1/sso/${providerId ?? ""}/callback`,
  );
  await page.getByRole("button", { name: "Continue" }).click();
  const request = await posted;
  await expect(page).toHaveURL((url) => url.origin === ORIGIN);
  return request;
}

test.afterAll(async ({ browser }) => {
  // Whatever happened, the instance is left without an Apple provider.
  if (providerId === undefined) return;
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  try {
    if (linkedMemberId !== undefined) {
      const links = listOf(
        await (await admin.request.get(`/api/v1/members/${linkedMemberId}/sso-links`)).json(),
        "links",
      );
      for (const link of links) {
        const id = propertyOf(link, "id");
        if (typeof id !== "string") continue;
        const unlinked = await admin.request.delete(
          `/api/v1/members/${linkedMemberId}/sso-links/${id}`,
          { headers: apiHeaders },
        );
        expect(unlinked.status(), "unlinking the member's Apple sign-in").toBe(204);
      }
    }
    if ((await appleProviders(admin)).some((each) => propertyOf(each, "id") === providerId)) {
      const removed = await admin.request.delete(`/api/v1/settings/sso-providers/${providerId}`, {
        headers: apiHeaders,
      });
      expect(removed.status(), "removing the Apple provider").toBe(204);
    }
  } finally {
    await admin.context().close();
  }
});

test("an admin adds Sign in with Apple with the Services ID, team, key and .p8", async ({
  browser,
}) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  try {
    // The family may have one Apple provider; one an earlier try left goes first.
    for (const left of await appleProviders(admin)) {
      const removed = await admin.request.delete(
        `/api/v1/settings/sso-providers/${String(propertyOf(left, "id"))}`,
        { headers: apiHeaders },
      );
      expect(removed.status(), "removing an Apple provider left over").toBe(204);
    }
    const privateKey = await (
      await admin.request.get(`${MOCK_APPLE_ORIGIN}/test/private-key`)
    ).text();
    expect(privateKey).toContain("-----BEGIN PRIVATE KEY-----");

    await admin.goto("/settings/sign-in?add=apple");
    const dialog = admin.getByRole("dialog", { name: "Dodaj dostawcę logowania" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("radio", { name: "Apple" })).toBeChecked();
    const redirectUri = dialog
      .getByRole("group", { name: "Adres zwrotny (przekierowania)" })
      .locator("code");
    await expect(redirectUri).toHaveText(new RegExp(`^${ORIGIN}/api/v1/sso/[\\w-]+/callback$`));
    const shownRedirectUri = (await redirectUri.textContent()) ?? "";
    await expect(dialog.getByLabel("Nazwa", { exact: true })).toHaveValue(PROVIDER_NAME);
    await dialog.getByLabel("Identyfikator usługi (Services ID)").fill(SERVICES_ID);
    await dialog.getByLabel("Identyfikator zespołu (Team ID)").fill(MOCK_APPLE_TEAM_ID);
    await dialog.getByLabel("Identyfikator klucza (Key ID)").fill(MOCK_APPLE_KEY_ID);
    await dialog.getByLabel("Klucz prywatny", { exact: true }).fill(privateKey);
    await dialog.getByRole("button", { name: "Dodaj dostawcę" }).click();
    await expect(admin.getByText(`Dodano: ${PROVIDER_NAME}.`)).toBeVisible();
    await expect(dialog).toBeHidden();

    providerId = shownRedirectUri.split("/").at(-2);
    expect(await appleProviders(admin)).toEqual([
      expect.objectContaining({
        id: providerId,
        kind: "apple",
        name: PROVIDER_NAME,
        issuer: APPLE_ISSUER,
        clientId: SERVICES_ID,
        appleKey: { teamId: MOCK_APPLE_TEAM_ID, keyId: MOCK_APPLE_KEY_ID },
        clientSecretSet: true,
        enabled: true,
        redirectUri: shownRedirectUri,
      }),
    ]);
  } finally {
    await admin.context().close();
  }
});

test("a Parent links Apple through its form_post, takes its relay email, and signs in with it", async ({
  browser,
}) => {
  const { page, credentials } = await signedInMember(browser, "parent");
  const { username } = credentials;
  try {
    await test.step("linking posts the name Apple sends on a first sign-in", async () => {
      await page.goto("/account/sign-in-methods");
      await expect(page.getByRole("region", { name: "Połączone logowania" })).toBeVisible();
      const session: unknown = await (await page.request.get("/api/v1/session")).json();
      const memberId = propertyOf(session, "member", "id");
      if (typeof memberId === "string") linkedMemberId = memberId;
      await page.getByRole("button", { name: `Połącz ${PROVIDER_NAME}` }).click();
      const posted = await signInAtApple(page);
      const form = new URLSearchParams(posted.postData() ?? "");
      expect(form.get("code")).toBeTruthy();
      expect(form.get("state")).toBeTruthy();
      expect(JSON.parse(form.get("user") ?? "null")).toMatchObject({
        name: { firstName: "Anna" },
        email: RELAY_EMAIL,
      });
      await expect(page).toHaveURL(`${ORIGIN}/account/sign-in-methods`);
      await expect(page.getByRole("button", { name: `Odłącz ${PROVIDER_NAME}` })).toBeEnabled();

      // Apple's relay address is its own, so it counts as verified.
      const methods: unknown = await (
        await page.request.get("/api/v1/account/sign-in-methods")
      ).json();
      const link = listOf(methods, "methods")
        .map((method) => propertyOf(method, "link"))
        .find((each) => propertyOf(each, "providerId") === providerId);
      expect(link).toMatchObject({
        providerKind: "apple",
        email: RELAY_EMAIL,
        emailVerified: true,
      });
    });

    await test.step("the relay email becomes their confirmed email, with no link", async () => {
      await page.goto("/account/profile");
      await page
        .getByRole("button", { name: `Użyj adresu ${RELAY_EMAIL} z konta ${PROVIDER_NAME}` })
        .click();
      await expect(page.getByText(`${RELAY_EMAIL} to teraz Twój e-mail.`)).toBeVisible();
      const profile: unknown = await (await page.request.get("/api/v1/account/profile")).json();
      expect(profile).toMatchObject({ email: RELAY_EMAIL, pendingEmail: null });
    });

    await test.step("signing in again, Apple posts no user field", async () => {
      await page.getByRole("button", { name: `Konto: ${username}` }).click();
      await page.getByRole("menuitem", { name: "Wyloguj się" }).click();
      await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
      await page.getByRole("button", { name: `Zaloguj się przez ${PROVIDER_NAME}` }).click();
      const posted = await signInAtApple(page);
      expect(new URLSearchParams(posted.postData() ?? "").has("user")).toBe(false);
      await expect(page).toHaveURL(`${ORIGIN}/`);
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
    });
  } finally {
    await page.context().close();
  }
});
