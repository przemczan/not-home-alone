import { z } from "zod";
import { defineRoute } from "./route.ts";

/** A module's key: lowercase words joined by hyphens, also its translation namespace. */
export const MODULE_KEY_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/**
 * A member's permission on a module (docs/modules/decisions/0010-permissions-and-role-defaults.md):
 * `none` hides the module from them everywhere (0009).
 */
export const permissions = ["edit", "view", "none"] as const;
export const permissionSchema = z
  .enum(permissions)
  .describe("A member's permission on a module: edit, view, or none, which hides the module.");
export type Permission = z.infer<typeof permissionSchema>;

export const moduleKeySchema = z
  .string()
  .regex(MODULE_KEY_PATTERN)
  .describe("The module's key, in kebab-case, such as `shopping-list`.");

export const moduleEntrySchema = z
  .strictObject({
    key: moduleKeySchema,
    on: z.boolean().describe("Whether the module is switched on for the whole instance."),
    requires: z
      .array(moduleKeySchema)
      .describe(
        "The keys of the modules it can only be on with: it can't go on while one is off, and goes off with any of them.",
      ),
    permission: permissionSchema.describe("The calling member's permission on the module."),
  })
  .describe("A module of the instance, as the calling member sees it.");

export type ModuleEntry = z.infer<typeof moduleEntrySchema>;

/** Listing the modules and switching one on or off (docs/modules/spec.md). */
export const modulesRoutes = {
  listModules: defineRoute({
    method: "get",
    path: "/api/v1/modules",
    operationId: "listModules",
    description:
      "Lists every module of the instance with whether it is on and the caller's permission on it.",
    access: "member",
    responses: {
      200: z
        .strictObject({
          modules: z.array(moduleEntrySchema).describe("Every module of the instance."),
        })
        .describe("Every module, in the order the instance registers them."),
    },
  }),
  switchModule: defineRoute({
    method: "put",
    path: "/api/v1/modules/:key/switch",
    operationId: "switchModule",
    description:
      "Switches a module on or off for the whole instance, at once and with no restart. Admins only, with a recent sign-in; an unknown key is `module-not-found`. Switching on a module while one it requires is off is `module-requires-module`; switching a module off also switches off every module that requires it, in one change.",
    access: "admin",
    recentSignIn: true,
    request: {
      params: z.strictObject({ key: z.string().max(64).describe("The module's key.") }),
      body: z
        .strictObject({ on: z.boolean().describe("Whether the module is to be on.") })
        .describe("The module's new switch."),
    },
    responses: { 200: moduleEntrySchema.describe("The module as it is now.") },
  }),
} as const;
