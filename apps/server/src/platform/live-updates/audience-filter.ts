import type { Permission } from "@nothomealone/contracts";
import type { Caller, ConnectionCaller } from "../http/caller.ts";

/**
 * Who a module event is for, which the module sets when it publishes
 * (docs/live-updates/decisions/0003-permission-filter.md): everyone with view on the module, or a
 * list of members, who still need view.
 */
export type ModuleAudience =
  { readonly kind: "module" } | { readonly kind: "members"; readonly memberIds: readonly string[] };

/** A platform event's audience: every signed-in member, or a list of members. */
export type PlatformAudience =
  | { readonly kind: "everyone" }
  | { readonly kind: "members"; readonly memberIds: readonly string[] };

/** Whom an event may reach: a module's event with its audience, or a platform event with its own. */
export type Delivery =
  | { readonly moduleKey: string; readonly audience: ModuleAudience }
  | { readonly moduleKey: null; readonly audience: PlatformAudience };

/** The modules' state now, which the filter reads at every send and replay. */
export interface ModuleAccess {
  isOn(moduleKey: string): boolean;
  permissionFor(
    member: Pick<Caller, "memberId" | "role" | "isAdmin">,
    moduleKey: string,
  ): Permission;
}

/** The member a socket belongs to, as the filter needs them. */
export type Recipient = Pick<Caller, "memberId" | "role" | "isAdmin">;

/**
 * Whether an event may reach a member now. A module event needs its module on, the member's
 * permission at least view, and the member in its audience. A platform event skips the module
 * gate, so `permissions-changed` reaches a member whose permission dropped to none.
 */
export function mayReach(delivery: Delivery, recipient: Recipient, modules: ModuleAccess): boolean {
  if (
    delivery.audience.kind === "members" &&
    !delivery.audience.memberIds.includes(recipient.memberId)
  ) {
    return false;
  }
  if (delivery.moduleKey === null) return true;
  return (
    modules.isOn(delivery.moduleKey) &&
    modules.permissionFor(recipient, delivery.moduleKey) !== "none"
  );
}

/**
 * Whether an event may reach an integration session now: only a module's event for everyone with
 * view on it, with the module on and the session's own permission view. An event for a list of
 * members is about a private item or a member, and a platform event is the members' alone.
 */
export function mayReachConnection(
  delivery: Delivery,
  connection: ConnectionCaller,
  modules: Pick<ModuleAccess, "isOn">,
): boolean {
  return (
    delivery.moduleKey !== null &&
    delivery.audience.kind === "module" &&
    modules.isOn(delivery.moduleKey) &&
    connection.permissionFor(delivery.moduleKey) !== "none"
  );
}
