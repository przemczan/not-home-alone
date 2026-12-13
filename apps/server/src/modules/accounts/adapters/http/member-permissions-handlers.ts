import { memberPermissionsRoutes } from "@nothomealone/contracts";
import { auditOriginOf } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type {
  GetMemberPermissions,
  SetMemberPermissions,
} from "../../application/member-permissions.ts";
import { signedInCaller } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";

/** A member's permission per module, which a Parent or an admin manages (0011). */
export interface MemberPermissionsServices {
  readonly getMemberPermissions: GetMemberPermissions;
  readonly setMemberPermissions: SetMemberPermissions;
}

export function createMemberPermissionsHandlers(
  services: MemberPermissionsServices,
): RouteHandlers {
  return {
    ...handle(memberPermissionsRoutes.getMemberPermissions, ({ params }, context) =>
      answeringProblems(() => {
        const permissions = services.getMemberPermissions.execute(
          signedInCaller(context),
          params.memberId,
        );
        return { status: 200, body: { permissions: [...permissions] } };
      }),
    ),

    ...handle(memberPermissionsRoutes.setMemberPermissions, ({ params, body }, context) =>
      answeringProblems(async () => {
        const permissions = await services.setMemberPermissions.execute(
          signedInCaller(context),
          params.memberId,
          body.permissions,
          auditOriginOf(context),
        );
        return { status: 200, body: { permissions: [...permissions] } };
      }),
    ),
  };
}
