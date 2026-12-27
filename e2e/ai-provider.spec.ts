import type { Page } from "@playwright/test";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { MOCK_AI_ADDRESS, MOCK_AI_FINDS, MOCK_AI_MODEL } from "./support/mock-ai-provider.ts";
import { itemRow, makeList, unique } from "./support/shopping-list.ts";
import { expect, test } from "./support/test.ts";

const SENTENCE = "jutro o 17 dentysta, kup mleko, niech Kunegunda zadzwoni do hydraulika";

/** The section of the family's AI provider in Settings › Integrations. */
function providerSection(page: Page) {
  return page.getByRole("region", { name: "Dostawca AI" });
}

test("an admin connects an AI provider, and a member adds what a sentence suggests", async ({
  browser,
}) => {
  const [admin, member] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "parent" },
  ]);
  const sentence = member.getByRole("textbox", { name: "Po prostu powiedz" });

  await test.step("without a provider, Just say it doesn't show", async () => {
    await member.goto("/");
    await expect(member.getByRole("list", { name: "Dziś w Twoich modułach" })).toBeVisible();
    await expect(sentence).toBeHidden();
  });

  await test.step("connect a model at home, turned on once its test passes", async () => {
    await admin.goto("/settings/integrations");
    await admin.getByRole("button", { name: "Połącz dostawcę" }).click();
    const form = admin.getByRole("dialog", { name: "Połącz dostawcę AI" });
    await form.getByRole("radio", { name: "Zgodny z OpenAI" }).click();
    await form.getByRole("textbox", { name: "Adres" }).fill(MOCK_AI_ADDRESS);
    await form.getByRole("checkbox", { name: "Ten adres jest w mojej sieci domowej" }).check();
    await expect(form.getByText("Zdania zostają w twojej sieci")).toBeVisible();
    await form.getByRole("button", { name: "Pokaż modele" }).click();
    await admin.getByRole("option", { name: MOCK_AI_MODEL }).click();
    await form.getByRole("button", { name: "Sprawdź", exact: true }).click();
    await expect(form.getByText("Działa", { exact: true })).toBeVisible();
    await expectTouchFriendly(admin);
    await form.getByRole("button", { name: "Włącz", exact: true }).click();
    await expect(form).toBeHidden();
    await expect(providerSection(admin).getByRole("switch", { name: "Włączony" })).toBeChecked();
  });

  const list = unique("Zakupy e2e");
  const listId = await makeList(member, list);

  await test.step("a sentence only suggests; the member picks, changes and confirms", async () => {
    await member.goto("/");
    await sentence.fill(SENTENCE);
    await member.getByRole("button", { name: "Zaproponuj" }).click();
    const dialog = member.getByRole("dialog", { name: "3 rzeczy do dodania" });
    const { event, item, task, taskPerson } = MOCK_AI_FINDS;
    await expect(dialog.getByText(`„${taskPerson}”`)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Dodaj 3" })).toBeDisabled();
    await expectTouchFriendly(member);

    await dialog.getByRole("button", { name: "Ktokolwiek" }).click();
    await dialog.getByRole("button", { name: `Zmień: ${item}` }).click();
    await dialog.getByLabel("Lista").selectOption({ label: list });
    await dialog.getByRole("button", { name: "Dodaj 3" }).click();
    await expect(member.getByText(`Dodano 3: ${event}, ${item}, ${task}`)).toBeVisible();
    await expect(sentence).toHaveValue("");

    await member.goto(`/shopping-list/${listId}`);
    await expect(itemRow(member, item)).toBeVisible();
    await member.goto("/tasks");
    await member.getByRole("tab", { name: "Wszystkie" }).click();
    await expect(member.getByRole("link", { name: task })).toBeVisible();
  });

  await test.step("turned off and removed, Just say it is gone", async () => {
    await providerSection(admin).getByRole("switch", { name: "Włączony" }).click();
    await admin.getByRole("button", { name: "Usuń dostawcę" }).click();
    await admin.getByRole("dialog").getByRole("button", { name: "Usuń dostawcę" }).click();
    await expect(admin.getByRole("button", { name: "Połącz dostawcę" })).toBeVisible();
    await member.goto("/");
    await expect(member.getByRole("list", { name: "Dziś w Twoich modułach" })).toBeVisible();
    await expect(sentence).toBeHidden();
  });
});
