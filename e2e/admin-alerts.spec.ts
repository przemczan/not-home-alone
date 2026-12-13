import { expect, test } from "@playwright/test";
import { signedInFamily, signedInMember } from "./support/family.ts";
import { apiHeaders, printAdminResetLink } from "./support/instance.ts";

test("an admin reset from the server's command alerts the other admins, and the alert opens the audit log", async ({
  browser,
}) => {
  // Another admin than the first, whom every other test signs in as.
  const { page: reset, credentials } = await signedInMember(browser, "parent");
  const [watcher] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  try {
    await test.step("a Parent is marked admin, so the command accepts them", async () => {
      const members: unknown = await (await watcher.request.get("/api/v1/members")).json();
      const marked = await watcher.request.put(
        `/api/v1/members/${idOf(members, credentials.username)}/admin`,
        {
          headers: apiHeaders,
          data: { isAdmin: true },
        },
      );
      expect(marked.status(), "marking the Parent admin").toBe(200);
    });

    // The command is another process, so no open screen hears of it: the watcher reloads.
    printAdminResetLink(credentials.username);

    await test.step("the other admin's bell shows the alert", async () => {
      await watcher.goto("/");
      // The first admin's count depends on the other tests, and its Polish word on the count.
      const bell = watcher.getByRole("link", { name: /^Powiadomienia, \d+ nieprzeczytan/ });
      await expect(bell).toBeVisible();
      await bell.click();
      await expect(watcher.getByRole("heading", { name: "Powiadomienia", level: 1 })).toBeVisible();
      const row = watcher
        .getByRole("list", { name: "Powiadomienia" })
        .getByRole("listitem")
        .filter({ hasText: credentials.username });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Zresetowano konto administratora");
      await expect(row).toContainText(`Hasło i drugi składnik konta ${credentials.username}`);
    });

    await test.step("opening it leads to the audit log", async () => {
      await watcher
        .getByRole("list", { name: "Powiadomienia" })
        .getByRole("listitem")
        .filter({ hasText: credentials.username })
        .getByRole("button")
        .click();
      await expect(watcher).toHaveURL(/\/settings\/audit-log$/);
    });
  } finally {
    await watcher.context().close();
    await reset.context().close();
  }
});

function idOf(answer: unknown, username: string): string {
  if (typeof answer === "object" && answer !== null && "members" in answer) {
    const members: unknown = answer.members;
    if (Array.isArray(members)) {
      for (const member of members as unknown[]) {
        if (
          typeof member === "object" &&
          member !== null &&
          "username" in member &&
          member.username === username &&
          "id" in member &&
          typeof member.id === "string"
        ) {
          return member.id;
        }
      }
    }
  }
  throw new Error(`No member ${username} in the family's members`);
}
