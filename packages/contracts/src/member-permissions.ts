import { z } from "zod";
import { memberIdSchema } from "./accounts.ts";
import { moduleKeySchema, permissionSchema } from "./modules.ts";
import { defineRoute } from "./route.ts";

const memberParamsSchema = z.strictObject({ memberId: memberIdSchema });

export const memberModulePermissionSchema = z
  .strictObject({
    key: moduleKeySchema,
    permission: permissionSchema.describe("The member's permission on the module now."),
    roleDefault: permissionSchema.describe("Their role's default permission on the module."),
    overridden: z
      .boolean()
      .describe("Whether the member's permission is set for them, differing from the default."),
  })
  .describe("A member's permission on one module.");

export type MemberModulePermission = z.infer<typeof memberModulePermissionSchema>;

export const memberPermissionsSchema = z
  .strictObject({
    permissions: z
      .array(memberModulePermissionSchema)
      .describe("Every module of the instance, in the order the instance registers them."),
  })
  .describe("The member's permission on each module.");

export type MemberPermissions = z.infer<typeof memberPermissionsSchema>;

/**
 * A member's permission per module (docs/accounts-and-access/decisions/0011-permissions-and-item-ownership.md):
 * their role's default unless one is set for them. A Parent manages a Child's, an admin anyone
 * else's; nobody their own. One the caller may not manage is `forbidden`.
 */
export const memberPermissionsRoutes = {
  getMemberPermissions: defineRoute({
    method: "get",
    path: "/api/v1/members/:memberId/permissions",
    operationId: "getMemberPermissions",
    description:
      "Lists the member's permission on each module, with their role's default and whether it differs from it.",
    access: "parent",
    request: { params: memberParamsSchema },
    responses: { 200: memberPermissionsSchema },
  }),
  setMemberPermissions: defineRoute({
    method: "put",
    path: "/api/v1/members/:memberId/permissions",
    operationId: "setMemberPermissions",
    description:
      "Sets the member's permission on the modules given, at once; modules left out keep theirs. A module set to its role's default follows the default again. An unknown module is `module-not-found`. Answers every module's permission.",
    access: "parent",
    recentSignIn: true,
    request: {
      params: memberParamsSchema,
      body: z
        .strictObject({
          permissions: z
            .record(z.string().max(64).describe("The module's key."), permissionSchema)
            .describe("The new permission of each module to change, by its key."),
        })
        .describe("The permissions to change."),
    },
    responses: { 200: memberPermissionsSchema },
  }),
} as const;
