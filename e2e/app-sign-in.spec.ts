import { createHash, randomBytes } from "node:crypto";
import {
  appSessionSchema,
  appSignInRedirectUris,
  EVENTS_PATH,
  problemSchema,
  problemTypes,
  sessionSchema,
} from "@nothomealone/contracts";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInMember } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";

/** The native app's request, as it opens `/app-sign-in` in the system browser. */
const appSignInPath = `/app-sign-in?${new URLSearchParams({
  redirect_uri: "https://app.example.test/sign-in",
  code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  code_challenge_method: "S256",
  state: "e2e-state_1",
}).toString()}`;

test("a member confirming the app's sign-in with a link the server doesn't allow is told so and stays", async ({
  browser,
}) => {
  const { page } = await signedInMember(browser, "parent");

  await page.goto(appSignInPath);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /^Zalogować się w aplikacji NotHomeAlone jako .+\?$/,
    }),
  ).toBeVisible();

  const answer = page.waitForResponse("**/api/v1/app-sign-in/codes");
  await page.getByRole("button", { name: "Kontynuuj" }).click();
  expect((await answer).status()).toBe(400);

  await expect(page.getByRole("alert")).toHaveText(
    "Ten link aplikacji jest niedozwolony. Nikogo nie zalogowano.",
  );
  await expect(page.getByRole("button", { name: "Kontynuuj" })).toBeDisabled();
  expect(new URL(page.url()).pathname).toBe("/app-sign-in");
  expect(new URL(page.url()).origin).toBe(ORIGIN);
});

test("a signed-out member signs in first and comes back to the app's sign-in", async ({
  browser,
}) => {
  const { page, credentials } = await signedInMember(browser, "parent");
  // Another browser, as the app opens the system's.
  const context = await browser.newContext({ baseURL: ORIGIN });
  const fresh = await context.newPage();
  try {
    await fresh.goto(appSignInPath);
    await expect(fresh.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
    await fresh.getByLabel("Nazwa użytkownika").fill(credentials.username);
    await fresh.getByLabel("Hasło", { exact: true }).fill(credentials.password);
    await fresh.getByRole("button", { name: "Zaloguj się", exact: true }).click();

    await expect(
      fresh.getByRole("heading", {
        level: 1,
        name: /^Zalogować się w aplikacji NotHomeAlone jako .+\?$/,
      }),
    ).toBeVisible();
    const url = new URL(fresh.url());
    expect(url.pathname).toBe("/app-sign-in");
    expect(url.searchParams.get("redirect_uri")).toBe("https://app.example.test/sign-in");
    expect(url.searchParams.get("code_challenge")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe("e2e-state_1");
  } finally {
    await context.close();
    await page.context().close();
  }
});

const appLink = appSignInRedirectUris[0] ?? "";

/** What a native app does: a PKCE pair and a state of its own, as RFC 7636 describes them. */
function appRequest(): { verifier: string; challenge: string; state: string; path: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(16).toString("base64url");
  const query = new URLSearchParams({
    redirect_uri: appLink,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });
  return { verifier, challenge, state, path: `/app-sign-in?${query.toString()}` };
}

/**
 * Presses Continue on the sign-in page and answers the app link's code and state, as the system
 * browser would hand them to the app. The link's host is the publisher's, which no test reaches:
 * the request is caught and answered here.
 */
async function confirmInBrowser(
  page: Page,
  path: string,
): Promise<{ code: string; state: string }> {
  let link: URL | undefined;
  await page.route("https://notnullsoft.pl/**", async (route) => {
    link = new URL(route.request().url());
    await route.fulfill({ status: 200, contentType: "text/plain", body: "The app opens here." });
  });
  await page.goto(path);
  await page.getByRole("button", { name: "Kontynuuj" }).click();
  await expect.poll(() => link?.href).toContain(appLink);
  const code = link?.searchParams.get("code") ?? "";
  const state = link?.searchParams.get("state") ?? "";
  expect(link?.origin + (link?.pathname ?? "")).toBe(appLink);
  return { code, state };
}

function swap(
  request: APIRequestContext,
  body: { code: string; codeVerifier: string },
): ReturnType<APIRequestContext["post"]> {
  return request.post(`${ORIGIN}/api/v1/app-sign-in/token`, {
    data: { ...body, redirectUri: appLink },
  });
}

/** Whether the server accepts a WebSocket on the events path with the bearer header, as the app opens it. */
async function openSocket(token: string): Promise<{ opened: boolean; close: () => void }> {
  // Node's own WebSocket (undici) takes request headers as an option, which the browser's doesn't.
  const socket: WebSocket = Reflect.construct(WebSocket, [
    `ws://localhost:${new URL(ORIGIN).port}${EVENTS_PATH}`,
    { headers: { Authorization: `Bearer ${token}` } },
  ]);
  const opened = await new Promise<boolean>((resolve) => {
    socket.addEventListener("open", () => {
      resolve(true);
    });
    socket.addEventListener("error", () => {
      resolve(false);
    });
  });
  return {
    opened,
    close: () => {
      socket.close();
    },
  };
}

/** The token no longer signs anyone in: the session answer says so, and a signed-in route refuses it. */
async function expectSignedOut(
  request: APIRequestContext,
  headers: Record<string, string>,
): Promise<void> {
  const session = sessionSchema.parse(
    await (await request.get(`${ORIGIN}/api/v1/session`, { headers })).json(),
  );
  expect(session.signedIn).toBe(false);
  const refused = await request.get(`${ORIGIN}/api/v1/account/sessions`, { headers });
  expect(refused.status()).toBe(401);
}

test("an app signs in through the browser, uses its bearer token everywhere and signs out", async ({
  browser,
  request,
}) => {
  const { page } = await signedInMember(browser, "parent");
  const member = sessionSchema.parse(await (await page.request.get("/api/v1/session")).json());
  if (!member.signedIn) throw new Error("The member isn't signed in");
  const app = appRequest();

  const { code, state } = await confirmInBrowser(page, app.path);
  expect(state).toBe(app.state);
  expect(code.length).toBeGreaterThanOrEqual(32);

  const swapped = await swap(request, { code, codeVerifier: app.verifier });
  expect(swapped.status()).toBe(200);
  const { token } = appSessionSchema.parse(await swapped.json());
  expect(token).not.toBe("");

  const bearer = { Authorization: `Bearer ${token}` };
  const asApp = sessionSchema.parse(
    await (await request.get(`${ORIGIN}/api/v1/session`, { headers: bearer })).json(),
  );
  expect(asApp.signedIn && asApp.member.id).toBe(member.member.id);

  const socket = await openSocket(token);
  try {
    expect(socket.opened).toBe(true);
  } finally {
    socket.close();
  }

  // The code is single-use: the same one, with the right verifier, is refused.
  const again = await swap(request, { code, codeVerifier: app.verifier });
  expect(again.status()).toBe(400);
  expect(problemSchema.parse(await again.json()).type).toBe(problemTypes.appSignInCodeInvalid);
  // ...and a reused code ends the session it started.
  await expectSignedOut(request, bearer);
});

test("an app signing out ends its token's session", async ({ browser, request }) => {
  const { page } = await signedInMember(browser, "parent");
  const app = appRequest();
  const { code } = await confirmInBrowser(page, app.path);
  const swapped = await swap(request, { code, codeVerifier: app.verifier });
  expect(swapped.status()).toBe(200);
  const { token } = appSessionSchema.parse(await swapped.json());
  const bearer = { Authorization: `Bearer ${token}` };

  expect((await request.get(`${ORIGIN}/api/v1/session`, { headers: bearer })).status()).toBe(200);
  const ended = await request.delete(`${ORIGIN}/api/v1/session`, { headers: bearer });
  expect(ended.ok()).toBe(true);

  await expectSignedOut(request, bearer);
  expect((await openSocket(token)).opened).toBe(false);
  // The browser's own session is a different one.
  expect((await page.request.get("/api/v1/session")).status()).toBe(200);
});
