import type { z } from "zod";

export type HttpMethod = "get" | "head" | "post" | "put" | "patch" | "delete";

/**
 * Who may call a platform route (docs/accounts-and-access/spec.md, Roles and permissions); the
 * server refuses to register a route whose level it doesn't know.
 * - `public`: anyone, signed in or not.
 * - `member`: any signed-in member.
 * - `parent`: a signed-in Parent, admin or not.
 * - `admin`: a signed-in Parent marked admin.
 * - `connection`: an integration session, never a member (docs/integrations/api.md).
 *
 * An integration session is refused every route but those of `connection` access and the module
 * routes marked `openToConnections`, the public ones included.
 */
export const accessLevels = ["public", "member", "parent", "admin", "connection"] as const;
export type Access = (typeof accessLevels)[number];

/**
 * The permission a module route needs (docs/modules/decisions/0010-permissions-and-role-defaults.md):
 * `view` lets a member read the module, `edit` change it too. `secret-link` is for a GET answered
 * to whoever holds a secret in its path, with no session, such as the calendar's iCal feed
 * (docs/modules/decisions/0015-secret-link-access.md): the route checks the secret itself. `admin`
 * is for a signed-in Parent marked admin, such as the webhooks' routes
 * (docs/architecture/decisions/0022-webhooks-and-connections.md).
 */
export const moduleAccessLevels = ["view", "edit", "admin", "secret-link"] as const;
export type ModuleAccess = (typeof moduleAccessLevels)[number];

/**
 * The statuses a route may declare: its successes, 303 for a redirect a browser follows, such as an
 * SSO callback's, and 304 for a conditional request whose copy is
 * still fresh. Every error is a problem (problem.ts).
 */
export type SuccessStatus = 200 | 201 | 202 | 204 | 206 | 303 | 304;

/** An error status, which always answers a problem (problem.ts). */
export type ProblemStatus =
  400 | 401 | 403 | 404 | 409 | 410 | 412 | 413 | 415 | 416 | 422 | 429 | 500 | 502 | 503 | 507;

/** Marks a success status answered with no body, such as a 204 or a HEAD's 200. */
export interface NoContent {
  readonly noContent: true;
  /** What the answer means, for the OpenAPI file. */
  readonly description: string;
}

/** A success status answered with no body; its meaning is in its headers or its status alone. */
export function noContent(description: string): NoContent {
  return { noContent: true, description };
}

/**
 * Marks a success status answered with bytes rather than JSON, such as a stored file: the server
 * streams them, and a client reads them through a link, an `<img>` or a `<video>`.
 */
export interface BinaryBody {
  readonly binary: true;
  /** The media type range the bytes are in, such as `image/png`, or the any-type range for a file. */
  readonly mediaType: string;
  /** What the bytes are, for the OpenAPI file. */
  readonly description: string;
}

/** A success status answered with bytes of `mediaType`. */
export function binary(options: {
  readonly mediaType: string;
  readonly description: string;
}): BinaryBody {
  return { binary: true, ...options };
}

/** What a route declares for a success status: a JSON body's schema, no body, or bytes. */
export type DeclaredResponse = z.ZodType | NoContent | BinaryBody;

/** Whether a declared response is answered with no body. */
export function isNoContent(response: DeclaredResponse): response is NoContent {
  return "noContent" in response;
}

/** Whether a declared response is answered with bytes rather than JSON. */
export function isBinary(response: DeclaredResponse): response is BinaryBody {
  return "binary" in response;
}

/** Whether a declared response is a JSON body, parsed and serialized with its schema. */
export function isJsonResponse(response: DeclaredResponse): response is z.ZodType {
  return !isNoContent(response) && !isBinary(response);
}

/**
 * A request body read as a byte stream rather than parsed as JSON, such as an upload's chunk: the
 * server hands it to the handler unread, so no body limit applies to it.
 */
export interface StreamBody {
  /** The one media type the body must have, such as `application/offset+octet-stream`. */
  readonly mediaType: string;
  /** What the bytes are, for the OpenAPI file. */
  readonly description: string;
}

/**
 * A route's path under its API version, in Fastify's form, with `:name` for a path parameter, e.g.
 * `/api/v1/members/:memberId`.
 */
export type VersionedPath = `/api/v1/${string}`;

/**
 * The platform's paths outside every API version, which a client calls before it knows which
 * version to speak (docs/architecture/decisions/0014-telling-old-apps-to-update.md).
 */
export const unversionedPaths = ["/api/meta"] as const;
export type UnversionedPath = (typeof unversionedPaths)[number];

interface RouteShape {
  readonly method: HttpMethod;
  readonly path: VersionedPath | UnversionedPath;
  readonly operationId: string;
  /** What the route does, for the OpenAPI file, which is the API's documentation (0016). */
  readonly description: string;
  /**
   * The caller must have signed in or confirmed their password within the last 10 minutes
   * (docs/accounts-and-access/decisions/0008-session-lifetimes.md); only for a signed-in access.
   */
  readonly recentSignIn?: true;
  /**
   * The route answers a member who must still replace a one-time password; every other signed-in
   * route answers them 403 `password-change-required`
   * (docs/accounts-and-access/decisions/0006-members-without-email.md). Public routes always answer.
   */
  readonly whilePasswordChangeRequired?: true;
  /**
   * The route takes a form another site's page posts, such as an SSO provider's `form_post` answer,
   * so the server's check that a request comes from the instance's own pages lets it through. Its
   * handler reads no cookie, so the request can't act as anyone signed in.
   */
  readonly crossSiteForm?: true;
  readonly request?: RouteRequest;
  /**
   * The response body of each success status the route answers with, or {@link noContent}, or
   * {@link binary}.
   */
  readonly responses: Readonly<Partial<Record<SuccessStatus, DeclaredResponse>>>;
  /** The headers a success status answers with, by their lowercase names. */
  readonly responseHeaders?: Readonly<Partial<Record<SuccessStatus, z.ZodObject>>>;
  /**
   * The headers a problem answers with besides its body, by its status and their lowercase names,
   * such as `Tus-Max-Size` on an upload's 413: what a client reads to explain the refusal.
   */
  readonly problemHeaders?: Readonly<Partial<Record<ProblemStatus, z.ZodObject>>>;
}

/** A JSON body, a stream body, or neither; never both. */
type RouteRequestBody =
  | { readonly body?: z.ZodType; readonly stream?: never }
  | { readonly body?: never; readonly stream: StreamBody };

type RouteRequest = {
  readonly params?: z.ZodObject;
  readonly query?: z.ZodObject;
  /** The request headers the route reads, by their lowercase names, as Node gives them. */
  readonly headers?: z.ZodObject;
} & RouteRequestBody;

/** A route of the platform or of accounts, open to the callers its `access` names. */
export interface PlatformRouteDefinition extends RouteShape {
  readonly module?: never;
  /** Versioned, or one of {@link unversionedPaths}. */
  readonly path: VersionedPath | UnversionedPath;
  readonly access: Access;
}

/**
 * A route of a switchable module (docs/modules/spec.md): it answers only while the module is on,
 * and only to a member whose permission on the module reaches its `access`; a `secret-link` GET
 * answers with no session, to the holder of its secret.
 */
export interface ModuleRouteDefinition extends RouteShape {
  /** The key of the module the route belongs to. */
  readonly module: string;
  /** Always versioned. */
  readonly path: VersionedPath;
  readonly access: ModuleAccess;
  /**
   * The route answers only a session the native app signed in with, never a browser's cookie
   * session; any other is 403 `mobile-app-only`
   * (docs/accounts-and-access/decisions/0016-mobile-app-sign-in.md), such as Location's routes only
   * the phone calls (docs/location/api.md#who-may-call). Only with `view` or `edit` access.
   */
  readonly appOnly?: true;
  /**
   * An integration session with view on the module may call the route too; any other route refuses
   * it with 403 `not-for-connections`
   * (docs/integrations/api.md#which-routes-a-connection-may-call). Only with `view` access. Its
   * handler gets no caller but `context.connection`, and answers shared items only.
   */
  readonly openToConnections?: true;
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
