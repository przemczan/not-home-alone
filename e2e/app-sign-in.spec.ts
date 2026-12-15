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
