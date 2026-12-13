import { problemTypes, type ModuleRouteDefinition } from "@nothomealone/contracts";
import {
  passwordChangeRefusal,
  recentSignInRefusal,
  signInRequired,
  type ModuleAccessGuard,
} from "../http/access-guard.ts";
import type { Caller } from "../http/caller.ts";
import { HttpProblem } from "../http/problems.ts";
import type { ModulePermissions } from "./module-permissions.ts";
import type { ModuleSwitches } from "./module-switches.ts";

/**
 * Guards module routes (docs/modules/spec.md), in this order:
 * 1. the module is off: 404 `module-switched-off`, for everyone, admins included;
 * 2. signed out: 401 `sign-in-required`;
 * 3. a one-time password still to replace: 403 `password-change-required`;
 * 4. the caller's permission is `none`, or `view` on an `edit` route: 403
 *    `module-permission-too-low`;
 * 5. the route needs a recent sign-in the caller lacks: 403 `recent-sign-in-required`.
 */
export class ModuleRouteGuard implements ModuleAccessGuard {
  readonly #switches: ModuleSwitches;
  readonly #permissions: ModulePermissions;

  constructor(switches: ModuleSwitches, permissions: ModulePermissions) {
    this.#switches = switches;
    this.#permissions = permissions;
  }

  refusal(route: ModuleRouteDefinition, caller: Caller | null, now: Date): HttpProblem | undefined {
    if (!this.#switches.isOn(route.module)) {
      return new HttpProblem(404, problemTypes.moduleSwitchedOff, {
        detail: `The module ${route.module} is switched off.`,
      });
    }
    if (caller === null) return signInRequired();
    const passwordChange = passwordChangeRefusal(route, caller);
    if (passwordChange !== undefined) return passwordChange;
    const permission = this.#permissions.permissionFor(caller, route.module);
    if (permission === "none" || (permission === "view" && route.access === "edit")) {
      return new HttpProblem(403, problemTypes.modulePermissionTooLow, {
        detail: `The module ${route.module} needs ${route.access}; your permission is ${permission}.`,
      });
    }
    return recentSignInRefusal(route, caller, now);
  }
}
