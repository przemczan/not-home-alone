import { randomUUID } from "node:crypto";
import { placeSchema } from "@nothomealone/contracts";
import { memberIdByUsername, signedInMember } from "./support/family.ts";
import { apiHeaders } from "./support/instance.ts";
import { useEnglish } from "./support/tasks.ts";
import { expect, test } from "./support/test.ts";

/*
 * The one switch against the real server: a new member starts Off, and turning on, pausing and
 * turning off each say who sees them and what waits
 * (docs/location/decisions/0012-one-location-switch.md).
 */
test("a member turns their location on, pauses it and turns it off", async ({ browser }) => {
  const { page, credentials } = await signedInMember(browser, "parent");
  await useEnglish(page);
  const memberId = await memberIdByUsername(page, credentials.username);
  const added = await page.request.post("/api/v1/location/places", {
    headers: apiHeaders,
    data: { name: `Shop ${randomUUID().slice(0, 8)}`, latitude: 52.2, longitude: 21 },
  });
  expect(added.status(), "adding a place").toBe(201);
  const place = placeSchema.parse(await added.json());
  const reminder = await page.request.post("/api/v1/location/reminders", {
    headers: apiHeaders,
    data: {
      text: "Buy batteries",
      memberId,
      when: "arrive",
      place: { kind: "place", placeId: place.id },
      repeat: "once",
    },
  });
  expect(reminder.status(), "setting a reminder").toBe(201);

  await page.goto("/location/sharing");
  await expect(page.getByRole("heading", { name: "Your location is off" })).toBeVisible();
  await expect(page.getByText("1 reminder waits")).toBeVisible();

  await page.getByRole("radio", { name: "On", exact: true }).click();
  const turnOn = page.getByRole("dialog", { name: "Turn on location?" });
  await expect(turnOn.getByRole("radio", { name: /^Nobody/ })).toBeChecked();
  await turnOn.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("heading", { name: "Your location is on" })).toBeVisible();
  await expect(page.getByText("Nobody sees you. Used for 1 reminder.")).toBeVisible();

  await page.getByRole("radio", { name: "Paused", exact: true }).click();
  const pause = page.getByRole("dialog", { name: "Pause location" });
  await expect(pause.getByText("1 reminder about you doesn't come")).toBeVisible();
  await pause.getByRole("button", { name: /^Pause until/ }).click();
  await expect(page.getByRole("heading", { name: /^Paused until/ })).toBeVisible();

  await page.getByRole("radio", { name: "Off", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Turn off location?" })
    .getByRole("button", { name: "Turn off" })
    .click();
  await expect(page.getByRole("heading", { name: "Your location is off" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("heading", { name: /^Paused until/ })).toBeVisible();

  await page.request.delete(`/api/v1/location/places/${place.id}`, { headers: apiHeaders });
  await page.context().close();
});
