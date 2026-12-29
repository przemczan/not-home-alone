import { placeWebhookEvents, webhookEventChoices } from "@nothomealone/contracts";
import { expect, it } from "vitest";
import { mayKnowWhoIsHome } from "./webhook.ts";

it("counts the same choices as about places as the screens do", () => {
  const aboutPlaces = webhookEventChoices.filter((choice) =>
    mayKnowWhoIsHome({ switchedOffBecause: null, events: [choice] }),
  );
  expect(aboutPlaces).toEqual(placeWebhookEvents);
});
