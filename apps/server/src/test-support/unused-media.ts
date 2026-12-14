import type { ModuleMedia } from "../platform/media/index.ts";

/** The media port of a module test that shares no image or video: it refuses any. */
export const unusedMedia: ModuleMedia = {
  prepare: () => Promise.reject(new Error("This test prepares no images or videos")),
};
