import { expect, test } from "./support/test.ts";
import { memberIdByUsername, signedInFamily, signedInMember } from "./support/family.ts";
import { apiHeaders, printAdminResetLink } from "./support/instance.ts";

const OWN_TIME_ZONE = "America/New_York";

test("an admin's own time zone, settings per type and quiet hours are kept, and the reset-admin command obeys them", async ({
  browser,
}) => {
  // Two Parents marked admin by the first, whose own settings every other test relies on.
  const [first] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const { page: admin, credentials: adminCredentials } = await signedInMember(browser, "parent");
  const { page: reset, credentials } = await signedInMember(browser, "parent");
  try {
    await test.step("both Parents are marked admin, so alerts reach them and the command accepts them", async () => {
      for (const username of [adminCredentials.username, credentials.username]) {
        const memberId = await memberIdByUsername(first, username);
        const marked = await first.request.put(`/api/v1/members/${memberId}/admin`, {
          headers: apiHeaders,
          data: { isAdmin: true },
        });
        expect(marked.status(), "marking the Parent admin").toBe(200);
      }
    });

    await test.step("the admin picks their own time zone in their profile", async () => {
      await admin.goto("/account/profile");
      await admin.getByLabel("Strefa czasowa", { exact: true }).selectOption(OWN_TIME_ZONE);
      await admin
        .getByRole("region", { name: "Język i strefa czasowa" })
        .getByRole("button", { name: "Zapisz zmiany" })
        .click();
      await expect(admin.getByText("Zmiany zapisane.")).toBeVisible();
    });

    await test.step("they turn the in-app list off for admin resets and set quiet hours", async () => {
      await admin.goto("/account/notifications");
      const inApp = admin
        .getByRole("group", { name: "Reset administratora" })
        .getByRole("switch", { name: "W aplikacji" });
      await expect(inApp).toBeChecked();
      await inApp.click();
      await expect(inApp).not.toBeChecked();

      await admin.getByRole("switch", { name: "Godziny ciszy" }).click();
      await admin.getByLabel("Od", { exact: true }).fill("21:30");
      await admin.getByLabel("Do", { exact: true }).fill("06:45");
      await admin.getByRole("button", { name: "Zapisz godziny ciszy" }).click();
      await expect(admin.getByText("Zapisano godziny ciszy.")).toBeVisible();
    });

    await test.step("after a reload all three are kept", async () => {
      await admin.reload();
      await expect(
        admin
          .getByRole("group", { name: "Reset administratora" })
          .getByRole("switch", { name: "W aplikacji" }),
      ).not.toBeChecked();
      await expect(admin.getByRole("switch", { name: "Godziny ciszy" })).toBeChecked();
      await expect(admin.getByLabel("Od", { exact: true })).toHaveValue("21:30");
      await expect(admin.getByLabel("Do", { exact: true })).toHaveValue("06:45");
      // The quiet hours' own line; the task reminders name the time zone too.
      await expect(admin.getByText("Według Twojej strefy czasowej")).toContainText(
        "America/New York",
      );

      await admin.goto("/account/profile");
      await expect(admin.getByLabel("Strefa czasowa", { exact: true })).toHaveValue(OWN_TIME_ZONE);
    });

    // The command is its own process, with the same settings gate as the server's.
    printAdminResetLink(credentials.username);

    await test.step("the admin's list shows no alert of the reset", async () => {
      await admin.goto("/notifications");
      await expect(admin.getByRole("heading", { name: "Powiadomienia", level: 1 })).toBeVisible();
      await expect(
        admin.getByText(`Hasło i drugi składnik konta ${credentials.username}`),
      ).toHaveCount(0);
    });
  } finally {
    await admin.context().close();
    await reset.context().close();
    await first.context().close();
  }
});
