import { expect, request as playwrightRequest } from "@playwright/test";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { unique } from "./support/shopping-list.ts";
import { test } from "./support/test.ts";

/** The status of the connection test, called with only the token, as an app does. */
async function connectionTestStatus(token: string): Promise<number> {
  const app = await playwrightRequest.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: { authorization: `Bearer ${token}` },
  });
  try {
    return (await app.get("/api/v1/integrations/this-connection")).status();
  } finally {
    await app.dispose();
  }
}

test("an admin connects an app, whose token works until they end it", async ({ browser }) => {
  const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const name = unique("Panel w kuchni");
  let token = "";

  await test.step("connect it and read its token, shown once", async () => {
    await admin.goto("/settings/integrations");
    await admin.getByRole("button", { name: "Połącz aplikację" }).click();
    const form = admin.getByRole("dialog", { name: "Połącz aplikację" });
    await form.getByRole("textbox", { name: "Nazwa" }).fill(name);
    await expectTouchFriendly(admin);
    await form.getByRole("button", { name: "Utwórz token" }).click();

    const ready = admin.getByRole("dialog", { name: `${name}: można już połączyć` });
    await expect(ready.getByRole("textbox", { name: "Adres" })).toHaveText(ORIGIN);
    token = (await ready.getByRole("textbox", { name: "Token" }).innerText()).trim();
    expect(await connectionTestStatus(token)).toBe(200);
    await ready.getByRole("button", { name: "Gotowe" }).click();
    await expect(ready).toBeHidden();
  });

  await test.step("end it, which refuses its token at once", async () => {
    // Only in the page: the notice that the connection ended is a list item with its name too.
    const row = admin.getByRole("main").getByRole("listitem").filter({ hasText: name });
    await row.getByRole("button").click();
    await admin
      .getByRole("dialog", { name })
      .getByRole("button", { name: "Zakończ", exact: true })
      .click();
    await admin.getByRole("button", { name: "Zakończ połączenie" }).click();
    await expect(row).toHaveCount(0);
    expect(await connectionTestStatus(token)).toBe(401);
  });
});
