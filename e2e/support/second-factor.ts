import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The setup key a new authenticator app's QR code panel shows, as a member types it into the app,
 * under its label: "Klucz konfiguracji" when setting up, another in Account › Sign-in methods.
 */
export async function readSetupKey(
  scope: Page | Locator,
  label = "Klucz konfiguracji",
): Promise<string> {
  const key = scope.getByRole("group", { name: label }).locator("code");
  await expect(key).toHaveText(/^[A-Z2-7]{16,}$/);
  return (await key.textContent()) ?? "";
}

/** Types a 6-digit code into a code's group of boxes, named by its label, as a paste fills them. */
export async function enterCode(scope: Page | Locator, label: string, code: string): Promise<void> {
  const group = scope.getByRole("group", { name: label });
  await group.getByRole("textbox", { name: "Cyfra 1 z 6" }).fill(code);
  await expect(group.getByRole("textbox", { name: "Cyfra 6 z 6" })).toHaveValue(code.at(-1) ?? "");
}

/**
 * The new recovery codes shown once, after set-up or an authenticator app's first enrolment: reads
 * them, ticks that they're saved, which alone lets the member go on, and goes on.
 */
export async function saveRecoveryCodes(page: Page, goOn: string): Promise<readonly string[]> {
  const list = page.getByRole("list", { name: "Twoje kody odzyskiwania" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  const codes = await list.getByRole("listitem").allTextContents();
  for (const code of codes) expect(code).toMatch(/^[a-z0-9]{5}-[a-z0-9]{5}$/);
  const button = page.getByRole("button", { name: goOn, exact: true });
  await expect(button).toBeDisabled();
  await page.getByRole("checkbox", { name: "Moje kody odzyskiwania są zapisane" }).check();
  await button.click();
  return codes;
}

/** The new authenticator app's QR code, which must load, as the page's own policy may block it. */
export async function expectQrCode(scope: Page | Locator): Promise<void> {
  const image = scope.getByRole("img", { name: "Kod QR dla aplikacji uwierzytelniającej" });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBeGreaterThan(0);
}
