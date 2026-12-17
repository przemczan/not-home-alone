import type { ModuleLinks } from "../platform/modules/index.ts";

/** The links port of a module test that resolves no link: it refuses any. */
export const unusedLinks: ModuleLinks = {
  resolve: () => {
    throw new Error("This test resolves no links");
  },
};
