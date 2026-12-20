import type { ModuleFamilyPosts } from "../platform/modules/index.ts";

/** The family posts port of a module test that posts nothing: it refuses any. */
export const unusedFamilyPosts: ModuleFamilyPosts = {
  refusal: () => {
    throw new Error("This test posts nothing to the family");
  },
  post: () => {
    throw new Error("This test posts nothing to the family");
  },
};
