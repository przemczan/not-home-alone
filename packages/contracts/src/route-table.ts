import { accountsRoutes } from "./accounts.ts";
import { platformRoutes } from "./platform.ts";
import type { RouteDefinition } from "./route.ts";

/** Every route of the API, which the server registers and the OpenAPI file is generated from. */
export const routeTable: readonly RouteDefinition[] = [
  ...Object.values(platformRoutes),
  ...Object.values(accountsRoutes),
];
