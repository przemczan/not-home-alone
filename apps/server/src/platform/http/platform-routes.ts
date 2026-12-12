import { platformRoutes } from "@nothomealone/contracts";
import type { Config } from "../config.ts";
import { handle, type RouteHandlers } from "./routes.ts";

/** The handlers of the platform's own routes: health and what anyone may know of the instance. */
export function createPlatformHandlers(config: Pick<Config, "defaultLanguage">): RouteHandlers {
  return {
    ...handle(platformRoutes.health, () => ({ status: 200, body: { status: "ok" } })),
    ...handle(platformRoutes.instance, () => ({
      status: 200,
      body: { defaultLanguage: config.defaultLanguage },
    })),
  };
}
