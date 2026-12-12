import { z } from "zod";
import { problemMediaType, problemSchema } from "./problem.ts";
import type { RouteDefinition } from "./route.ts";

type JsonSchema = z.core.JSONSchema.JSONSchema;

interface Parameter {
  readonly name: string;
  readonly in: "path" | "query";
  readonly required: boolean;
  /** A property's schema, which JSON Schema also allows to be `true` or `false`. */
  readonly schema: z.core.JSONSchema._JSONSchema;
}

interface Response {
  readonly description: string;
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
  readonly parameters?: readonly Parameter[];
  readonly requestBody?: { readonly required: true; readonly content: Content };
  readonly responses: Readonly<Record<string, Response>>;
}

type Content = Readonly<Record<string, { readonly schema: JsonSchema }>>;

export interface OpenApiDocument {
  readonly openapi: "3.1.0";
  readonly info: { readonly title: string; readonly version: string };
  readonly paths: Readonly<Record<string, Readonly<Record<string, Operation>>>>;
}

/** The OpenAPI 3.1 document of the routes, whose schemas are JSON Schema 2020-12 as zod writes it. */
export function openApiDocument(routes: readonly RouteDefinition[]): OpenApiDocument {
  const paths: Record<string, Record<string, Operation>> = {};
  for (const route of routes) {
    const path = openApiPath(route.path);
    paths[path] = { ...paths[path], [route.method]: operationOf(route) };
  }
  return { openapi: "3.1.0", info: { title: "NotHomeAlone API", version: "v1" }, paths };
}

function operationOf(route: RouteDefinition): Operation {
  const parameters = [
    ...parametersOf(route.request?.params, "path"),
    ...parametersOf(route.request?.query, "query"),
  ];
  const body = route.request?.body;
  return {
    operationId: route.operationId,
    description: route.description,
    ...(route.module !== undefined && { "x-module": route.module }),
    "x-access": route.access,
    ...(route.recentSignIn && { "x-recent-sign-in": true }),
    ...(parameters.length > 0 && { parameters }),
    ...(body && { requestBody: { required: true, content: jsonContent(body, "input") } }),
    responses: {
      ...Object.fromEntries(
        Object.entries(route.responses).map(([status, schema]) => [
          status,
          {
            description: schema.description ?? `${status} response`,
            content: jsonContent(schema, "output"),
          },
        ]),
      ),
      // Every error of every route is a problem (0006), whatever its status.
      default: problemResponse(),
    },
  };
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
    required: location === "path" || required.includes(name),
    schema: property,
  }));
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
