import type { ModuleAppSessions } from "../platform/modules/index.ts";

/** App sessions for a composition whose modules ask for none. */
export const unusedAppSessions: ModuleAppSessions = {
  liveOf: () => [],
};
