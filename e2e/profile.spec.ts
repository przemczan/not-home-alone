import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { memberColourStyle } from "./support/members.ts";

/** An 8×6 PNG photo, which the server crops to a 512 px square avatar. */
const PHOTO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAEUlEQVR4nGO4ZmWFFTEMpAQAP4Q94cqAvcIAAAAASUVORK5CYII=",
  "base64",
);

/** The signed-in member's id and display name, from their session. */
async function memberOf(page: Page): Promise<{ id: string; displayName: string }> {
  const response = await page.request.get("/api/v1/session");
  expect(response.status(), "reading the session").toBe(200);
  const session: unknown = await response.json();
  if (
    typeof session === "object" &&
    session !== null &&
    "member" in session &&
    typeof session.member === "object" &&
    session.member !== null &&
    "id" in session.member &&
    typeof session.member.id === "string" &&
    "displayName" in session.member &&
    typeof session.member.displayName === "string"
  ) {
    return { id: session.member.id, displayName: session.member.displayName };
  }
  throw new Error("The session names no signed-in member");
}

/** The age a member born on 15 May of `year` turns at their next birthday, today included. */
function turningOn15May(year: number): number {
  const today = new Date();
  const birthdayPassed =
    today.getMonth() > 4 || (today.getMonth() === 4 && today.getDate() > 15) ? 1 : 0;
  return today.getFullYear() + birthdayPassed - year;
}

test("a Parent sets a Child's colour, birthday and photo, which Members shows", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const { id: childId, displayName } = await memberOf(child);
  const turns = turningOn15May(2018);

  await test.step("the Parent opens the Child's Profile section", async () => {
    await parent.goto(`/members/${childId}`);
    await expect(parent.getByRole("heading", { level: 1, name: displayName })).toBeVisible();
    await expect(parent.getByRole("tab", { name: "Profil" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  await test.step("the Parent sets the colour and birthday", async () => {
    await parent
      .getByRole("radiogroup", { name: "Kolor" })
      .getByRole("radio", { name: "Fioletowy" })
      .check();
    await parent.getByLabel("Dzień").selectOption("15");
    await parent.getByLabel("Miesiąc").selectOption("5");
    await parent.getByLabel("Rok (opcjonalnie)").fill("2018");
    await parent.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(parent.getByText("Zmiany zapisane.")).toBeVisible();
  });

  await test.step("the Parent uploads a photo for the Child", async () => {
    await parent
      .getByLabel("Plik zdjęcia")
      .setInputFiles({ name: "child.png", mimeType: "image/png", buffer: PHOTO });
    await expect(parent.getByRole("button", { name: "Usuń zdjęcie" })).toBeVisible();
  });

  await test.step("the Child's page shows the birthday to the Child too", async () => {
    await child.goto(`/members/${childId}`);
    await expect(child.getByText(new RegExp(`15 maja · Kończy ${String(turns)} `))).toBeVisible();
    // A Child manages no profile on the Members pages, not even their own.
    await expect(child.getByRole("tab", { name: "Profil" })).toHaveCount(0);
  });

  await test.step("Members shows the Child's photo in their colour", async () => {
    await parent.goto("/members");
    // The name beside the avatar says who it is, so the avatar itself is hidden from assistive tech.
    const avatar = parent
      .getByRole("list", { name: "Osoby" })
      .getByRole("link", { name: new RegExp(`^${displayName}`) })
      .getByRole("img", { name: displayName, exact: true, includeHidden: true });
    await expect(avatar).toHaveAttribute("style", memberColourStyle("violet"));
    await expect(avatar.locator("img")).toHaveAttribute(
      "src",
      new RegExp(`^(${ORIGIN})?/api/v1/files/[0-9a-f-]{36}$`),
    );
  });
});
