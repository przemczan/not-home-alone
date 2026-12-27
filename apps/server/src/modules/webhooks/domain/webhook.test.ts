import { homeOrAwayWebhookEvents, webhookEventChoices } from "@nothomealone/contracts";
import { expect, it } from "vitest";
import { mayKnowWhoIsHome } from "./webhook.ts";

it("counts the same choices as home or away as the screens do", () => {
  const homeOrAway = webhookEventChoices.filter((choice) =>
    mayKnowWhoIsHome({ switchedOffBecause: null, events: [choice] }),
  );
  expect(homeOrAway).toEqual(homeOrAwayWebhookEvents);
});
