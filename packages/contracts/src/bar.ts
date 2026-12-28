import { z } from "zod";
import { moduleKeySchema } from "./modules.ts";
import { defineRoute } from "./route.ts";

/** How many modules fit in the mobile app's bar, between Today and More. */
export const BAR_MODULES_MAX = 3;

export const barSchema = z
  .strictObject({
    modules: z
      .array(moduleKeySchema)
      .min(1)
      .max(BAR_MODULES_MAX)
      .refine((modules) => new Set(modules).size === modules.length, {
        message: "A module is picked twice.",
      })
      .nullable()
      .describe(
        "The keys of the modules the member picked, each once, in the bar's order; a picked module stays here while it is switched off or not open to the member. Null for a member who never chose, or went back to the default bar.",
      ),
  })
  .describe("What the member picked for the mobile app's bar, between Today and More.");

export type Bar = z.infer<typeof barSchema>;

/**
 * The caller's own bar in the mobile app
 * (docs/mobile-app/decisions/0042-each-member-picks-their-bar.md): only what they picked, as the
 * app lays the bar out.
 */
export const barRoutes = {
  getOwnBar: defineRoute({
    method: "get",
    path: "/api/v1/account/bar",
    operationId: "getOwnBar",
    description:
      "Answers the modules the caller picked for their bar in the mobile app, or null while they never chose.",
    access: "member",
    responses: { 200: barSchema },
  }),
  setOwnBar: defineRoute({
    method: "put",
    path: "/api/v1/account/bar",
    operationId: "setOwnBar",
    description:
      "Saves the modules the caller picked for their bar and their order; answers the bar now. Null clears the picks, so the caller counts as never having chosen. A module that is switched off or not open to the caller is saved too. A key no module has, or one of a module only admins have, is `module-not-found`; no module, more than three or the same one twice is `validation-failed`. A change sends the caller's devices a `bar-changed` live event.",
    access: "member",
    request: { body: barSchema },
    responses: { 200: barSchema },
  }),
} as const;
