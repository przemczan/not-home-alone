import { expect, type Page } from "@playwright/test";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { unique } from "./support/shopping-list.ts";
import { test } from "./support/test.ts";
import { homeNetworkAddress, startWebhookReceiver } from "./support/webhook-receiver.ts";

/** Dismisses the toast with these words, which on a phone covers the buttons at the page's end. */
async function dismissToast(page: Page, words: string): Promise<void> {
  await page
    .getByRole("listitem")
    .filter({ hasText: words })
    .getByRole("button", { name: "Dismiss" })
    .click();
  await expect(page.getByText(words)).toHaveCount(0);
}

test("an admin makes a webhook, tests it, switches it off and on, and ends it", async ({
  browser,
}) => {
  const host = homeNetworkAddress();
  test.skip(host === undefined, "This machine has no address in a private network");
  if (host === undefined) return;

  const receiver = await startWebhookReceiver(host);
  try {
    const [admin] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
    const name = unique("Tablica");

    await test.step("make it and read its signing secret, shown once", async () => {
      await admin.goto("/settings/integrations");
      await admin.getByRole("button", { name: "Nowy webhook" }).click();
      const form = admin.getByRole("dialog", { name: "Nowy webhook" });
      await form.getByRole("textbox", { name: "Nazwa" }).fill(name);
      await form.getByRole("textbox", { name: "Adres" }).fill(receiver.address);
      await form.getByRole("checkbox", { name: "Ten adres jest w mojej sieci domowej" }).check();
      await form.getByRole("checkbox", { name: "Zadanie jest zrobione" }).check();
      await expectTouchFriendly(admin);
      await form.getByRole("button", { name: "Utwórz webhook" }).click();

      const ready = admin.getByRole("dialog", { name: "Webhook jest gotowy" });
      await expect(ready.getByRole("textbox", { name: "Sekret podpisu" })).toHaveText(/^whsec_/);
      await ready.getByRole("button", { name: "Gotowe" }).click();
      await expect(admin.getByRole("heading", { level: 1, name })).toBeVisible();
    });

    await test.step("send a test, which arrives signed", async () => {
      await admin.getByRole("button", { name: "Wyślij test" }).click();
      await expect(admin.getByText("Test dotarł. Adres odpowiedział 204.")).toBeVisible();
      await expect(
        admin.getByRole("main").getByRole("listitem").filter({ hasText: "Dostarczono · 204" }),
      ).toBeVisible();
      expect(receiver.calls).toHaveLength(1);
      expect(receiver.calls[0]?.headers["webhook-signature"]).toMatch(/^v1,/);
    });

    await test.step("switch it off and on", async () => {
      await admin.getByRole("button", { name: "Wyłącz", exact: true }).click();
      await expect(admin.getByText("Wyłączony przez administratora")).toBeVisible();
      await dismissToast(admin, `Wyłączono: ${name}`);
      await admin.getByRole("button", { name: "Włącz", exact: true }).click();
      await expect(admin.getByText("Wyłączony przez administratora")).toBeHidden();
      await dismissToast(admin, `Włączono: ${name}`);
    });

    await test.step("end it", async () => {
      await admin.getByRole("button", { name: "Zakończ webhook" }).click();
      await admin
        .getByRole("dialog", { name })
        .getByRole("button", { name: "Zakończ webhook" })
        .click();
      await expect(admin).toHaveURL(/\/settings\/integrations$/);
      await expect(admin.getByRole("main").getByRole("link", { name })).toHaveCount(0);
    });
  } finally {
    await receiver.close();
  }
});

test("a member lets connections know when they are home, which starts off", async ({ browser }) => {
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  await parent.goto("/location/sharing");

  const choice = parent.getByRole("switch", {
    name: "Połączenia mogą wiedzieć, kiedy jestem w domu",
  });
  await expect(choice).not.toBeChecked();
  await choice.click();
  await expect(parent.getByText("bo nikomu nie udostępniasz lokalizacji")).toBeVisible();

  await parent.reload();
  await expect(choice).toBeChecked();
});
