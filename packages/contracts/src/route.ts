import type { z } from "zod";

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

/**
 * Who may call a platform route (docs/accounts-and-access/spec.md, Roles and permissions); the
 * server refuses to register a route whose level it doesn't know.
 * - `public`: anyone, signed in or not.
 * - `member`: any signed-in member.
 * - `parent`: a signed-in Parent, admin or not.
 * - `admin`: a signed-in Parent marked admin.
 */
export const accessLevels = ["public", "member", "parent", "admin"] as const;
export type Access = (typeof accessLevels)[number];

/**
 * The permission a module route needs (docs/modules/decisions/0010-permissions-and-role-defaults.md):
 * `view` lets a member read the module, `edit` change it too.
 */
export const moduleAccessLevels = ["view", "edit"] as const;
export type ModuleAccess = (typeof moduleAccessLevels)[number];

/** The success statuses a route declares a body for; every error is a problem (problem.ts). */
export type SuccessStatus = 200 | 201 | 202;

interface RouteShape {
  readonly method: HttpMethod;
  /** Fastify's form, with `:name` for a path parameter, e.g. `/api/v1/members/:memberId`. */
  readonly path: `/api/v1/${string}`;
  readonly operationId: string;
  /** What the route does, for the OpenAPI file, which is the API's documentation (0016). */
  readonly description: string;
  /**
   * The caller must have signed in or confirmed their password within the last 10 minutes
   * (docs/accounts-and-access/decisions/0008-session-lifetimes.md); only for a signed-in access.
   */
  readonly recentSignIn?: true;
  readonly request?: {
    readonly params?: z.ZodObject;
    readonly query?: z.ZodObject;
    readonly body?: z.ZodType;
  };
  /** The response body of each success status the route answers with. */
  readonly responses: Readonly<Partial<Record<SuccessStatus, z.ZodType>>>;
}

/** A route of the platform or of accounts, open to the callers its `access` names. */
export interface PlatformRouteDefinition extends RouteShape {
  readonly module?: never;
  readonly access: Access;
}

/**
 * A route of a switchable module (docs/modules/spec.md): it answers only while the module is on,
 * and only to a member whose permission on the module reaches its `access`.
 */
export interface ModuleRouteDefinition extends RouteShape {
  /** The key of the module the route belongs to. */
  readonly module: string;
  readonly access: ModuleAccess;
}

/**
 * One route of the API (docs/architecture/decisions/0006-api-shape-and-versioning.md): the server
 * registers it, the web app's client is typed from it, and the OpenAPI file is generated from it.
 */
export type RouteDefinition = PlatformRouteDefinition | ModuleRouteDefinition;

/** Keeps a route's literal types, so the server and the web client infer its schemas. */
export function defineRoute<const Route extends RouteDefinition>(route: Route): Route {
  return route;
}

/** Whether the route belongs to a switchable module. */
export function isModuleRoute(route: RouteDefinition): route is ModuleRouteDefinition {
  return route.module !== undefined;
}
