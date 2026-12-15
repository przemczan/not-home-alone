import { expect, test } from "./support/test.ts";
import { signedInMember } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";

test("a member sees both their devices in Account › Sessions and signs the shared one out", async ({
  browser,
}) => {
  const { page: own, credentials } = await signedInMember(browser, "parent");

  // A second device, signed in through the sign-in page and marked shared.
  const sharedContext = await browser.newContext({ baseURL: ORIGIN });
  const shared = await sharedContext.newPage();
  try {
    await shared.goto("/sign-in");
    await shared.getByLabel("Nazwa użytkownika").fill(credentials.username);
    await shared.getByLabel("Hasło", { exact: true }).fill(credentials.password);
    await shared.getByRole("checkbox", { name: "To jest wspólne urządzenie" }).check();
    await shared.getByRole("button", { name: "Zaloguj się", exact: true }).click();
    await expect(shared.getByRole("button", { name: /^Konto: / })).toBeVisible();

    await own.goto("/");
    await own.getByRole("button", { name: /^Konto: / }).click();
    await own.getByRole("menuitem", { name: "Sesje" }).click();
    await expect(own.getByRole("heading", { name: "Konto", level: 1 })).toBeVisible();
    await expect(own.getByRole("heading", { name: "Zalogowano na 2", level: 2 })).toBeVisible();

    const cards = own.getByRole("main").getByRole("listitem");
    await expect(cards).toHaveCount(2);
    const thisDevice = cards.filter({ has: own.getByText("To urządzenie", { exact: true }) });
    const sharedDevice = cards.filter({
      has: own.getByText("Wspólne urządzenie", { exact: true }),
    });
    await expect(thisDevice).toHaveCount(1);
    await expect(sharedDevice).toHaveCount(1);
    await expect(sharedDevice.getByText("To urządzenie", { exact: true })).toHaveCount(0);
    await expectTouchFriendly(own);

    await sharedDevice.getByRole("button", { name: /^Wyloguj z: / }).click();
    // It asks first, as it can't be undone.
    const confirm = own.getByRole("dialog", { name: /^Wylogować z: .+\?$/ });
    await confirm.getByRole("button", { name: "Wyloguj", exact: true }).click();
    await expect(own.getByText(/^Wylogowano z: .+\.$/)).toBeVisible();
    await expect(cards).toHaveCount(1);
    await expect(thisDevice).toHaveCount(1);

    // The shared device's next request is signed out.
    await shared.reload();
    await expect(shared.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
    await expect(shared).toHaveURL(/\/sign-in/);

    // This device stays signed in.
    await own.reload();
    await expect(own.getByRole("heading", { name: "Konto", level: 1 })).toBeVisible();
    await expect(own.getByRole("heading", { name: "Zalogowano na 1", level: 2 })).toBeVisible();
  } finally {
    await sharedContext.close();
    await own.context().close();
  }
});
