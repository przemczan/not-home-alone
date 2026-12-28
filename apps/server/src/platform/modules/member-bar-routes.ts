import { barRoutes, problemTypes, type Bar } from "@nothomealone/contracts";
import { HttpProblem } from "../http/problems.ts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { MemberBars } from "./member-bars.ts";
import type { ModuleRegistry } from "./module-registry.ts";

export interface MemberBarHandlersDependencies {
  readonly bars: Pick<MemberBars, "pickedBy" | "pick">;
  readonly registry: Pick<ModuleRegistry, "get">;
}

/** The handlers of the caller's own bar in the mobile app; not audited, as it is the caller's. */
export function createMemberBarHandlers({
  bars,
  registry,
}: MemberBarHandlersDependencies): RouteHandlers {
  const barOf = (memberId: string): Bar => {
    const picked = bars.pickedBy(memberId);
    return { modules: picked === null ? null : [...picked] };
  };
  // A module only admins have has no place in the app, as it has none among the permissions.
  const canBePicked = (moduleKey: string): boolean => {
    const module = registry.get(moduleKey);
    return module !== undefined && module.adminsOnly !== true;
  };

  return {
    ...handle(barRoutes.getOwnBar, (_input, context) => ({
      status: 200,
      body: barOf(callerIdOf(context)),
    })),
    ...handle(barRoutes.setOwnBar, ({ body }, context) => {
      const memberId = callerIdOf(context);
      const unknown = (body.modules ?? []).filter((moduleKey) => !canBePicked(moduleKey));
      if (unknown.length > 0) {
        throw new HttpProblem(404, problemTypes.moduleNotFound, {
          detail: `No module for the bar has the key ${unknown.join(", ")}.`,
        });
      }
      bars.pick(memberId, body.modules);
      return { status: 200, body: barOf(memberId) };
    }),
  };
}

function callerIdOf(context: RequestContext): string {
  if (context.caller === null) throw new Error("A member route ran without a caller");
  return context.caller.memberId;
}
