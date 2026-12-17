import type { ResolvedLink, StoredLink } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleFactory,
  type ModuleLinks,
  type ModuleMemberHolder,
} from "../platform/modules/index.ts";

/**
 * A module for tests only, standing in for a module that stores links, such as chat: it keeps the
 * platform's `links` port it was built with, so a test resolves links through the real app.
 */
export class LinkProbe {
  #links: ModuleLinks | undefined;

  readonly module: ModuleFactory = (platform) => {
    this.#links = platform.links;
    return {
      key: "link-probe",
      nameKey: "name",
      roleDefaults: { parent: "edit", child: "edit" },
      routes: [],
      eventTypes: [],
      memberRemoved: () => noFilesToRemove,
      deleteData: () => noFilesToRemove,
    };
  };

  /** The link as the member sees it now, as the platform resolves it. */
  resolve(member: ModuleMemberHolder, link: StoredLink): ResolvedLink {
    if (this.#links === undefined) throw new Error("The link probe wasn't built into an app");
    return this.#links.resolve(member, link);
  }
}
