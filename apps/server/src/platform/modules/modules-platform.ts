import {
  modulesRoutes,
  problemTypes,
  type ModuleEntry,
  type RouteDefinition,
} from "@nothomealone/contracts";
import type { AuditLog } from "../audit/audit-log.ts";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import type { DomainEventBus } from "../events/domain-event-bus.ts";
import type { Caller } from "../http/caller.ts";
import { HttpProblem } from "../http/problems.ts";
import { auditOriginOf, type RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { ModuleDefinition } from "./module-definition.ts";
import { ModuleRouteGuard } from "./module-guard.ts";
import { ModulePermissions } from "./module-permissions.ts";
import { ModuleRegistry } from "./module-registry.ts";
import { ModuleSwitches } from "./module-switches.ts";

export interface ModulesPlatformDependencies {
  /** The instance's modules, as `src/modules.ts` lists them; tests pass their own. */
  readonly modules: readonly ModuleDefinition[];
  readonly db: Db;
  /** The instance's family. */
  readonly familyId: string;
  readonly events: DomainEventBus;
  readonly clock: Clock;
  /** Where each module switch and each change of a member's permissions is recorded. */
  readonly auditLog: Pick<AuditLog, "record">;
}

/** The modules as the rest of the server uses them. */
export interface ModulesPlatform {
  readonly registry: ModuleRegistry;
  readonly switches: ModuleSwitches;
  readonly permissions: ModulePermissions;
  readonly guard: ModuleRouteGuard;
  /** Every module's routes, to register with {@link ModulesPlatform.guard}. */
  readonly routes: readonly RouteDefinition[];
  /** The handlers of every module's routes and of the platform's modules routes. */
  readonly handlers: RouteHandlers;
}

/**
 * Builds the registry from the modules given, checking each against the contract, then loads the
 * switches: throws a `ModuleRegistrationError` when a definition breaks the contract, so the server
 * doesn't start.
 */
export function createModulesPlatform(dependencies: ModulesPlatformDependencies): ModulesPlatform {
  const registry = new ModuleRegistry(dependencies.modules);
  const switches = new ModuleSwitches({ ...dependencies, registry });
  const permissions = new ModulePermissions({ ...dependencies, registry });
  const moduleRoutes = registry.all().flatMap((module) => module.routes);

  const entryOf = (module: ModuleDefinition, caller: Caller): ModuleEntry => ({
    key: module.key,
    on: switches.isOn(module.key),
    permission: permissions.permissionFor(caller, module.key),
  });

  const handlers: RouteHandlers = {
    ...Object.fromEntries(moduleRoutes.map(({ route, handler }) => [route.operationId, handler])),
    ...handle(modulesRoutes.listModules, (_input, context) => {
      const caller = signedInCaller(context);
      return {
        status: 200,
        body: { modules: registry.all().map((module) => entryOf(module, caller)) },
      };
    }),
    ...handle(modulesRoutes.switchModule, async ({ params, body }, context) => {
      const caller = signedInCaller(context);
      const module = registry.get(params.key);
      if (module === undefined) {
        throw new HttpProblem(404, problemTypes.moduleNotFound, {
          detail: `No module has the key ${params.key}.`,
        });
      }
      // Recorded here rather than from ModuleSwitched: only the request knows where it came from.
      if (await switches.switch(module.key, body.on, caller.memberId)) {
        dependencies.auditLog.record({
          type: "module.switched",
          details: { module: module.key, on: body.on },
          actor: { kind: "member", memberId: caller.memberId },
          targetMemberId: null,
          outcome: "succeeded",
          origin: auditOriginOf(context),
        });
      }
      return { status: 200, body: entryOf(module, caller) };
    }),
  };

  return {
    registry,
    switches,
    permissions,
    guard: new ModuleRouteGuard(switches, permissions),
    routes: moduleRoutes.map(({ route }) => route),
    handlers,
  };
}

/** The caller of a route whose access needs one; the guard has checked that already. */
function signedInCaller(context: RequestContext): Caller {
  if (context.caller === null) throw new Error("A signed-in route ran without a caller");
  return context.caller;
}
