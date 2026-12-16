import {
  LINK_TITLE_MAX_LENGTH,
  linkPathSchema,
  type ResolvedLink,
  type StoredLink,
} from "@nothomealone/contracts";
import type { ModuleLinks, ModuleMemberHolder } from "./module-definition.ts";
import type { ModulePermissions } from "./module-permissions.ts";
import type { ModuleRegistry } from "./module-registry.ts";
import type { ModuleSwitches } from "./module-switches.ts";

export interface ModuleLinkResolverDependencies {
  readonly registry: Pick<ModuleRegistry, "get">;
  readonly switches: Pick<ModuleSwitches, "isOn">;
  readonly permissions: Pick<ModulePermissions, "permissionFor">;
  /** The instance's family. */
  readonly familyId: string;
}

/**
 * Resolves stored links on every read, never storing what it answers, so switching a module back
 * on brings every link to it back (docs/modules/decisions/0017-links-as-built.md). The checks run
 * in the route gate's order: which modules are off is no secret, so the switch comes before the
 * member's permission, and a member with none never reaches the module.
 */
export class ModuleLinkResolver implements ModuleLinks {
  readonly #dependencies: ModuleLinkResolverDependencies;

  constructor(dependencies: ModuleLinkResolverDependencies) {
    this.#dependencies = dependencies;
  }

  resolve(member: ModuleMemberHolder, link: StoredLink): ResolvedLink {
    const { registry, switches, permissions, familyId } = this.#dependencies;
    const notAvailable: ResolvedLink = { state: "not-available", module: link.module };
    const target = registry.get(link.module)?.linkTarget;
    if (target === undefined) return notAvailable;
    if (!switches.isOn(link.module)) return { state: "switched-off", module: link.module };
    if (permissions.permissionFor(member, link.module) === "none") return notAvailable;
    const item = target.resolve({ familyId, member, itemId: link.itemId });
    if (item === undefined) return notAvailable;
    return {
      state: "available",
      module: link.module,
      itemId: link.itemId,
      title: titleOf(item.title),
      path: appPathOf(link, item.path),
    };
  }
}

/** The item's path, which a module builds itself: one that isn't a path of this app is a bug. */
function appPathOf(link: StoredLink, path: string): string {
  if (!linkPathSchema.safeParse(path).success) {
    throw new Error(`Module ${link.module} resolved ${link.itemId} to a path outside the app`);
  }
  return path;
}

/** The title cut to what a resolved link holds, never splitting a character in two. */
function titleOf(title: string): string {
  if (title.length <= LINK_TITLE_MAX_LENGTH) return title;
  const cut = title.slice(0, LINK_TITLE_MAX_LENGTH);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}
