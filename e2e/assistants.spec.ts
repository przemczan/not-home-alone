import { expect, type Page } from "@playwright/test";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders } from "./support/instance.ts";
import { expectConsistentScreen, expectTouchFriendly } from "./support/layout.ts";
import { unique } from "./support/shopping-list.ts";
import { test } from "./support/test.ts";

/** Where the assistant is sent back to; the page never reaches it, as the test answers instead. */
const WAY_BACK = "https://assistant.example.test/callback";

/** The PKCE pair of the assistant (RFC 7636's example). */
const CODE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

/** A text value of a JSON answer. */
function textIn(body: unknown, key: string): string {
  const value: unknown =
    typeof body === "object" && body !== null ? Reflect.get(body, key) : undefined;
  if (typeof value !== "string") throw new Error(`The answer has no ${key}`);
  return value;
}

/** Lets members connect assistants. Every test shares the setting, so it stays on. */
async function allowAssistants(admin: Page): Promise<void> {
  const allowed = await admin.request.put("/api/v1/integrations/assistant-settings", {
    headers: apiHeaders,
    data: { allowed: true, modules: ["calendar", "tasks", "shopping-list", "notes"] },
  });
  expect(allowed.status(), "allowing assistants").toBe(200);
}

/** Registers the assistant, as one connecting for the first time does, and answers its id. */
async function registerAssistant(page: Page, name: string): Promise<string> {
  const registered = await page.request.post("/oauth/register", {
    data: { client_name: name, redirect_uris: [WAY_BACK] },
  });
  expect(registered.status(), "registering the assistant").toBe(201);
  return textIn(await registered.json(), "client_id");
}

/** The assistant adds a task through the MCP server, with the code the member's Allow gave it. */
async function addTaskThroughAssistant(
  page: Page,
  { clientId, code, title }: { clientId: string; code: string; title: string },
): Promise<void> {
  const swapped = await page.request.post("/oauth/token", {
    form: {
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      code_verifier: CODE_VERIFIER,
      redirect_uri: WAY_BACK,
    },
  });
  expect(swapped.status(), "swapping the code").toBe(200);
  const added = await page.request.post("/mcp", {
    headers: {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${textIn(await swapped.json(), "access_token")}`,
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "add_task", arguments: { title } },
    },
  });
  expect(added.status(), "adding a task").toBe(200);
}

test("a member connects an assistant, sees what it added, and ends it", async ({ browser }) => {
  const [admin, member] = await signedInFamily(browser, [
    { role: "parent", isAdmin: true },
    { role: "parent" },
  ]);
  await allowAssistants(admin);
  const name = unique("Claude");
  const title = unique("Kupić bilety");
  const clientId = await registerAssistant(member, name);
  let code = "";

  await test.step("allow it, which leads back to the assistant with a code", async () => {
    await member.route(`${WAY_BACK}?*`, (route) => route.fulfill({ body: "Back" }));
    const asked = new URLSearchParams({
      client_id: clientId,
      redirect_uri: WAY_BACK,
      state: "e2e-state_1",
      code_challenge: CODE_CHALLENGE,
      code_challenge_method: "S256",
    });
    await member.goto(`/connect-assistant?${asked.toString()}`);
    await expect(
      member.getByRole("heading", { level: 1, name: `Połączyć ${name} z Twoim kontem?` }),
    ).toBeVisible();
    await expectTouchFriendly(member);
    await expectConsistentScreen(member);
    await member.getByRole("button", { name: "Zezwól" }).click();

    await member.waitForURL(`${WAY_BACK}?*`);
    const back = new URL(member.url()).searchParams;
    expect(back.get("state")).toBe("e2e-state_1");
    code = back.get("code") ?? "";
  });

  await test.step("a task it adds says so", async () => {
    await addTaskThroughAssistant(member, { clientId, code, title });
    await member.goto("/tasks");
    // It is for nobody, so it isn't among the member's own.
    await member.getByRole("tab", { name: "Wszystkie" }).click();
    await expect(
      member.getByRole("img", { name: new RegExp(`za pomocą ${name}$`, "u") }),
    ).toBeVisible();
  });

  await test.step("end it in Account › Assistants", async () => {
    await member.goto("/account/assistants");
    const row = member.getByRole("main").getByRole("listitem").filter({ hasText: name });
    await row.getByRole("button").click();
    await member
      .getByRole("dialog", { name })
      .getByRole("button", { name: "Zakończ", exact: true })
      .click();
    await member.getByRole("button", { name: "Zakończ połączenie" }).click();
    await expect(row).toHaveCount(0);
  });
});
