import type { ModulePlatform } from "../platform/modules/index.ts";
import { unreachableOutgoingRequests } from "./unused-outgoing.ts";

/** The ports only the webhooks module uses, for a module test that sends nothing anywhere. */
export const unusedWebhookPorts: Pick<
  ModulePlatform,
  "outgoingRequests" | "homeOrAway" | "adminAlerts"
> = {
  outgoingRequests: unreachableOutgoingRequests,
  homeOrAway: { mayKnowWhenHome: () => false, connectionMayKnow: () => undefined },
  adminAlerts: { webhookSwitchedOff: () => undefined },
};
