import { z } from "zod";
import { problemMediaType, problemSchema } from "./problem.ts";
import { SESSION_COOKIE_NAME } from "./sessions.ts";
import {
  isBinary,
  isNoContent,
  type DeclaredResponse,
  type RouteDefinition,
  type StreamBody,
  type SuccessStatus,
} from "./route.ts";

type JsonSchema = z.core.JSONSchema.JSONSchema;

interface Parameter {
  readonly name: string;
  readonly in: "path" | "query" | "header";
  readonly description?: string;
  readonly required: boolean;
  /** A property's schema, which JSON Schema also allows to be `true` or `false`. */
  readonly schema: z.core.JSONSchema._JSONSchema;
}

interface Header {
  readonly description?: string;
  readonly required: boolean;
  readonly schema: z.core.JSONSchema._JSONSchema;
}

interface Response {
  /** Required by OpenAPI; left out only when a JSON body's schema has none, which a check catches. */
  readonly description?: string;
  readonly headers?: Readonly<Record<string, Header>>;
  /** Left out for an answer with no body. */
  readonly content?: Content;
}

interface RequestBody {
  readonly required: boolean;
  readonly description?: string;
  readonly content: Content;
}

interface Operation {
  readonly operationId: string;
  readonly description: string;
  /** The module the route belongs to, whose switch and permission gate it. */
  readonly "x-module"?: string;
  /** Who may call the route, as its contract's `access` says: a module route's permission on it. */
  readonly "x-access": RouteDefinition["access"];
  /** Present when the caller must have signed in within the last 10 minutes. */
  readonly "x-recent-sign-in"?: true;
  /** Present when only a session the native app signed in with may call the route. */
  readonly "x-app-only"?: true;
  /** Present when an integration session with view on the module may call the route too. */
  readonly "x-open-to-connections"?: true;
  /** How a signed-in caller proves their session; left out for a route anyone may call. */
  readonly security?: readonly SecurityRequirement[];
  readonly parameters?: readonly Parameter[];
  readonly requestBody?: RequestBody;
  readonly responses: Readonly<Record<string, Response>>;
}

type Content = Readonly<Record<string, { readonly schema: JsonSchema }>>;

type SecuritySchemeName = keyof typeof securitySchemes;
type SecurityRequirement = Readonly<Partial<Record<SecuritySchemeName, readonly []>>>;

/**
 * How a caller proves their session (docs/architecture/decisions/0007-mobile-app-authentication.md):
 * a browser by its cookie, the native app by its bearer token. Both name the same server-side
 * sessions; a route takes either.
 */
const securitySchemes = {
  sessionCookie: {
    type: "apiKey",
    in: "cookie",
    name: SESSION_COOKIE_NAME,
    description:
      "A browser's session cookie, set by signing in on the web app. A data-changing request with it must come from the instance's own pages and send `x-nha-request: 1`.",
  },
  bearer: {
    type: "http",
    scheme: "bearer",
    description:
      "The native app's session token, from `exchangeAppSignInCode`, or an integration session's, as `Authorization: Bearer <token>`; never in the query string. An integration session calls only the operations with `x-access` `connection` or `x-open-to-connections`.",
  },
} as const;

/** Every signed-in route takes a session by either scheme. */
const signedInSecurity: readonly SecurityRequirement[] = [{ sessionCookie: [] }, { bearer: [] }];
/** An `appOnly` route's and an integration session's: only a bearer token. */
const bearerSecurity: readonly SecurityRequirement[] = [{ bearer: [] }];

export interface OpenApiDocument {
  readonly openapi: "3.1.0";
  readonly info: { readonly title: string; readonly version: string };
  readonly paths: Readonly<Record<string, Readonly<Record<string, Operation>>>>;
  readonly components: { readonly securitySchemes: typeof securitySchemes };
}

/** The OpenAPI 3.1 document of the routes, whose schemas are JSON Schema 2020-12 as zod writes it. */
export function openApiDocument(routes: readonly RouteDefinition[]): OpenApiDocument {
  const paths: Record<string, Record<string, Operation>> = {};
  for (const route of routes) {
    const path = openApiPath(route.path);
    paths[path] = { ...paths[path], [route.method]: operationOf(route) };
  }
  return {
    openapi: "3.1.0",
    info: { title: "NotHomeAlone API", version: "v1" },
    paths,
    components: { securitySchemes },
  };
}

function operationOf(route: RouteDefinition): Operation {
  const parameters = [
    ...parametersOf(route.request?.params, "path"),
    ...parametersOf(route.request?.query, "query"),
    ...parametersOf(route.request?.headers, "header"),
  ];
  const requestBody = requestBodyOf(route);
  return {
    operationId: route.operationId,
    description: route.description,
    ...(route.module !== undefined && { "x-module": route.module }),
    "x-access": route.access,
    ...(route.recentSignIn && { "x-recent-sign-in": true }),
    ...(isAppOnly(route) && { "x-app-only": true }),
    ...(route.module !== undefined && route.openToConnections && { "x-open-to-connections": true }),
    ...(isSignedIn(route) && { security: isBearerOnly(route) ? bearerSecurity : signedInSecurity }),
    ...(parameters.length > 0 && { parameters }),
    ...(requestBody && { requestBody }),
    responses: {
      ...Object.fromEntries(
        Object.entries(route.responses).map(([status, response]) => [
          status,
          successResponse(
            response,
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.entries gives the keys of `responses`, which are success statuses.
            route.responseHeaders?.[Number(status) as SuccessStatus],
          ),
        ]),
      ),
      // A problem with headers of its own is listed under its status, with them.
      ...Object.fromEntries(
        Object.entries(route.problemHeaders ?? {}).map(([status, headers]) => [
          status,
          { ...problemResponse(), headers: headersOf(headers) },
        ]),
      ),
      // Every error of every route is a problem (0006), whatever its status.
      default: problemResponse(),
    },
  };
}

/** Whether the route needs a session: every route but a public one or a secret link's. */
function isSignedIn(route: RouteDefinition): boolean {
  return route.access !== "public" && route.access !== "secret-link";
}

function isAppOnly(route: RouteDefinition): boolean {
  return route.module !== undefined && route.appOnly === true;
}

function isBearerOnly(route: RouteDefinition): boolean {
  return isAppOnly(route) || route.access === "connection";
}

function requestBodyOf(route: RouteDefinition): RequestBody | undefined {
  const { body, stream } = route.request ?? {};
  if (stream) return streamBody(stream);
  if (body) {
    return {
      // A body the schema lets be left out, such as one added after a route was released.
      required: !body.safeParse(undefined).success,
      ...(body.description !== undefined && { description: body.description }),
      content: jsonContent(body, "input"),
    };
  }
  return undefined;
}

function streamBody(stream: StreamBody): RequestBody {
  return {
    required: true,
    description: stream.description,
    content: binaryContent(stream.mediaType),
  };
}

function successResponse(response: DeclaredResponse, headers: z.ZodObject | undefined): Response {
  return { ...responseBody(response), ...(headers && { headers: headersOf(headers) }) };
}

function responseBody(response: DeclaredResponse): Response {
  if (isNoContent(response)) return { description: response.description };
  if (isBinary(response)) {
    return { description: response.description, content: binaryContent(response.mediaType) };
  }
  return {
    ...(response.description !== undefined && { description: response.description }),
    content: jsonContent(response, "output"),
  };
}

function headersOf(schema: z.ZodObject): Record<string, Header> {
  const { properties = {}, required = [] } = jsonSchemaOf(schema, "output");
  return Object.fromEntries(
    Object.entries(properties).map(([name, property]) => [
      name,
      { ...descriptionOf(property), required: required.includes(name), schema: property },
    ]),
  );
}

function problemResponse(): Response {
  return {
    description: problemSchema.description ?? "An error.",
    content: { [problemMediaType]: { schema: jsonSchemaOf(problemSchema, "output") } },
  };
}

function parametersOf(schema: z.ZodObject | undefined, location: Parameter["in"]): Parameter[] {
  if (!schema) return [];
  const { properties = {}, required = [] } = jsonSchemaOf(schema, "input");
  return Object.entries(properties).map(([name, property]) => ({
    name,
    in: location,
    ...descriptionOf(property),
    required: location === "path" || required.includes(name),
    schema: property,
  }));
}

/** A parameter's or header's description, which OpenAPI reads beside its schema rather than in it. */
function descriptionOf(property: z.core.JSONSchema._JSONSchema): { readonly description?: string } {
  return typeof property === "object" && property.description !== undefined
    ? { description: property.description }
    : {};
}

function binaryContent(mediaType: string): Content {
  return { [mediaType]: { schema: { type: "string", format: "binary" } } };
}

function jsonContent(schema: z.ZodType, io: "input" | "output"): Content {
  return { "application/json": { schema: jsonSchemaOf(schema, io) } };
}

/** The schema without its `$schema` key, which OpenAPI's own dialect declaration replaces. */
function jsonSchemaOf(schema: z.ZodType, io: "input" | "output"): JsonSchema {
  const { $schema: _dialect, ...jsonSchema }: JsonSchema = z.toJSONSchema(schema, { io });
  return jsonSchema;
}

/** Fastify's `:name` path parameters in OpenAPI's `{name}` form. */
function openApiPath(path: string): string {
  return path.replaceAll(/:([A-Za-z0-9_]+)/g, "{$1}");
}
