import type {
  FamilyPost,
  FamilyPosted,
  FamilyPostRefusal,
  ModuleDefinition,
  ModuleFamilyPosts,
  ModuleFamilyPostTarget,
  ModuleMemberHolder,
  Permission,
} from "./module-definition.ts";
import type { ModulePermissions } from "./module-permissions.ts";
import type { ModuleRegistry } from "./module-registry.ts";
import type { ModuleSwitches } from "./module-switches.ts";

/** A family post asked for while `refusal` answers one: a bug of the posting module, or a race. */
export class FamilyPostRefused extends Error {
  override readonly name = "FamilyPostRefused";
  readonly refusal: FamilyPostRefusal;

  constructor(refusal: FamilyPostRefusal) {
    super(`The family post was refused: ${refusal}`);
    this.refusal = refusal;
  }
}

export interface ModuleFamilyPosterDependencies {
  readonly registry: Pick<ModuleRegistry, "familyPostTarget">;
  readonly switches: Pick<ModuleSwitches, "isOn">;
  readonly permissions: Pick<ModulePermissions, "permissionFor">;
}

/**
 * Routes family posts to the one module that takes them
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md), checked in the
 * route gate's order: its switch first, then the author's permission on it.
 */
export class ModuleFamilyPoster implements ModuleFamilyPosts {
  readonly #dependencies: ModuleFamilyPosterDependencies;

  constructor(dependencies: ModuleFamilyPosterDependencies) {
    this.#dependencies = dependencies;
  }

  refusal(member: ModuleMemberHolder): FamilyPostRefusal | undefined {
    const target = this.#dependencies.registry.familyPostTarget();
    return target === undefined ? "switched-off" : this.#refusalOf(target, member);
  }

  post(post: FamilyPost): FamilyPosted {
    const target = this.#dependencies.registry.familyPostTarget();
    if (target === undefined) throw new FamilyPostRefused("switched-off");
    const refusal = this.#refusalOf(target, post.author);
    if (refusal !== undefined) throw new FamilyPostRefused(refusal);
    return target.familyPost.post(post);
  }

  #refusalOf(
    target: ModuleWithFamilyPost,
    member: ModuleMemberHolder,
  ): FamilyPostRefusal | undefined {
    const { switches, permissions } = this.#dependencies;
    if (!switches.isOn(target.key)) return "switched-off";
    const permission = permissions.permissionFor(member, target.key);
    return reaches(permission, target.familyPost.needs) ? undefined : "permission-too-low";
  }
}

/** The module that takes family posts. */
export type ModuleWithFamilyPost = ModuleDefinition & {
  readonly familyPost: ModuleFamilyPostTarget;
};

/** Whether the permission is at least what is needed: edit reaches view too. */
function reaches(permission: Permission, needs: Exclude<Permission, "none">): boolean {
  return permission === "edit" || permission === needs;
}
