import type { ModuleAppPush } from "../platform/notifications/index.ts";

/** The app push port of a module test that sends none: it reaches no phone. */
export const unusedAppPush: ModuleAppPush = {
  send: () => 0,
};
