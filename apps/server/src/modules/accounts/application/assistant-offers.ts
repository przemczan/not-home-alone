import {
  inShownOrder,
  type AssistantModule,
  type AssistantSettings,
} from "../domain/assistant-settings.ts";
import { permissionOn, type Connection, type ConnectionPermission } from "../domain/connection.ts";
import type { Role } from "../domain/member.ts";
import type { AssistantModuleAccess } from "../ports/assistant-module-access.ts";
import type { AssistantSettingsRepository } from "../ports/assistant-repositories.ts";

/** The member an assistant acts as, or would. */
export interface AssistantHolder {
  readonly familyId: string;
  readonly memberId: string;
  readonly role: Role;
}

/** Why a member can't connect an assistant now, as the contracts' `assistantSignInRefusals`. */
export type AssistantRefusal = "not-allowed" | "child" | "no-modules";

/** What a member may give an assistant, and what one may do in a module, both as of now. */
export class AssistantOffers {
  readonly #settings: Pick<AssistantSettingsRepository, "current">;
  readonly #access: AssistantModuleAccess;

  constructor(dependencies: {
    readonly settings: Pick<AssistantSettingsRepository, "current">;
    readonly access: AssistantModuleAccess;
  }) {
    this.#settings = dependencies.settings;
    this.#access = dependencies.access;
  }

  refusalFor(holder: AssistantHolder): AssistantRefusal | null {
    if (!this.#settings.current(holder.familyId).allowed) return "not-allowed";
    if (holder.role !== "parent") return "child";
    return this.#modulesFor(holder).length === 0 ? "no-modules" : null;
  }

  /** The modules the member may tick; none while they may not connect an assistant. */
  offeredTo(holder: AssistantHolder): readonly AssistantModule[] {
    return this.refusalFor(holder) === null ? this.#modulesFor(holder) : [];
  }

  /**
   * The assistant's permission on a module now: its member's own, on a module they ticked, an admin
   * still offers and that is on; otherwise none.
   */
  permissionFor(
    holder: AssistantHolder,
    connection: Pick<Connection, "modules">,
    moduleKey: string,
  ): ConnectionPermission {
    if (permissionOn(connection, moduleKey) === "none") return "none";
    return this.#permissionIn(this.#settings.current(holder.familyId), holder, moduleKey);
  }

  #modulesFor(holder: AssistantHolder): readonly AssistantModule[] {
    const settings = this.#settings.current(holder.familyId);
    return inShownOrder(settings.modules).filter(
      (key) => this.#permissionIn(settings, holder, key) !== "none",
    );
  }

  #permissionIn(
    settings: AssistantSettings,
    { memberId, role }: AssistantHolder,
    moduleKey: string,
  ): ConnectionPermission {
    if (!settings.modules.includes(moduleKey) || !this.#access.isOn(moduleKey)) return "none";
    // An assistant never acts as an admin, whoever its member is.
    return this.#access.permissionFor({ memberId, role, isAdmin: false }, moduleKey);
  }
}
