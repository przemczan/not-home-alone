import { problemTypes, type ModuleRouteDefinition } from "@nothomealone/contracts";
import {
  accessRefusal,
  notForConnections,
  passwordChangeRefusal,
  recentSignInRefusal,
  signInRequired,
  type ModuleAccessGuard,
} from "../http/access-guard.ts";
import type { Caller, ConnectionCaller } from "../http/caller.ts";
import { HttpProblem } from "../http/problems.ts";
import type { Permission } from "./module-definition.ts";
import type { ModulePermissions } from "./module-permissions.ts";
import type { ModuleSwitches } from "./module-switches.ts";

/**
 * Guards module routes (docs/modules/spec.md), in this order:
 * 1. the module is off: 404 `module-switched-off`, for everyone, admins included;
 * 2. a `secret-link` route: let through, signed in or not, as its handler checks the secret
 *    (docs/modules/decisions/0015-secret-link-access.md);
 * 3. signed out: 401 `sign-in-required`;
 * 4. a one-time password still to replace: 403 `password-change-required`;
 * 5. an `admin` route: answered as the platform's own admin routes are; otherwise the caller's
 *    permission is `none`, or `view` on an `edit` route: 403 `module-permission-too-low`;
 * 6. an `appOnly` route called with a session the native app didn't sign in with: 403
 *    `mobile-app-only` (docs/location/api.md#who-may-call);
 * 7. the route needs a recent sign-in the caller lacks: 403 `recent-sign-in-required`.
 */
export class ModuleRouteGuard implements ModuleAccessGuard {
  readonly #switches: ModuleSwitches;
  readonly #permissions: ModulePermissions;

  constructor(switches: ModuleSwitches, permissions: ModulePermissions) {
    this.#switches = switches;
    this.#permissions = permissions;
  }

  refusal(route: ModuleRouteDefinition, caller: Caller | null, now: Date): HttpProblem | undefined {
    if (!this.#switches.isOn(route.module)) return moduleSwitchedOff(route.module);
    // The secret in its path is the only key, which its handler checks; it gets no caller.
    if (route.access === "secret-link") return undefined;
    if (caller === null) return signInRequired();
    const passwordChange = passwordChangeRefusal(route, caller);
    if (passwordChange !== undefined) return passwordChange;
    if (route.access === "admin") {
      // The platform's own check, so an admin without a second factor learns what lets them.
      return accessRefusal({ ...route, access: "admin" }, caller, now);
    }
    const permission = this.#permissions.permissionFor(caller, route.module);
    if (permission === "none" || (permission === "view" && route.access === "edit")) {
      return permissionTooLow(route.module, route.access, permission);
    }
    if (route.appOnly === true && caller.sessionClient !== "app") {
      return new HttpProblem(403, problemTypes.mobileAppOnly);
    }
    return recentSignInRefusal(route, caller, now);
  }

  connectionRefusal(
    route: ModuleRouteDefinition,
    connection: ConnectionCaller,
  ): HttpProblem | undefined {
    // First, so a closed route answers a connection the same whatever its module's switch.
    if (route.openToConnections !== true) return notForConnections();
    if (!this.#switches.isOn(route.module)) return moduleSwitchedOff(route.module);
    const permission = connection.permissionFor(route.module);
    return permission === "none"
      ? permissionTooLow(route.module, route.access, permission)
      : undefined;
  }
}

export function moduleSwitchedOff(moduleKey: string): HttpProblem {
  return new HttpProblem(404, problemTypes.moduleSwitchedOff, {
    detail: `The module ${moduleKey} is switched off.`,
  });
}

export function permissionTooLow(
  moduleKey: string,
  needed: string,
  permission: Permission,
): HttpProblem {
  return new HttpProblem(403, problemTypes.modulePermissionTooLow, {
    detail: `The module ${moduleKey} needs ${needed}; your permission is ${permission}.`,
  });
}
