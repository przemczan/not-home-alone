import type { z } from "zod";

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

/**
 * One route of the API (docs/architecture/decisions/0006-api-shape-and-versioning.md): the server
 * registers it, the web app's client is typed from it, and the OpenAPI file is generated from it.
 */
export interface RouteDefinition {
  readonly method: HttpMethod;
  /** Fastify's form, with `:name` for a path parameter, e.g. `/api/v1/members/:memberId`. */
  readonly path: `/api/v1/${string}`;
  readonly operationId: string;
  readonly request?: {
    readonly params?: z.ZodObject;
    readonly query?: z.ZodObject;
    readonly body?: z.ZodType;
  };
  /** The response body of each status code the route answers with. */
  readonly responses: Readonly<Record<number, z.ZodType>>;
}

export const routeTable: readonly RouteDefinition[] = [];
