import {
  accessLevels,
  isModuleRoute,
  moduleAccessLevels,
  type RouteDefinition,
  type SuccessStatus,
} from "@nothomealone/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { z } from "zod";
import { systemClock, type Clock } from "../clock.ts";
import { accessRefusal, type ModuleAccessGuard } from "./access-guard.ts";
import type { Caller } from "./caller.ts";
import type { HttpProblem } from "./problems.ts";
import { requestContextOf, type RequestContext } from "./request-context.ts";

type RequestSchemas<Route extends RouteDefinition> = NonNullable<Route["request"]>;

/** The parsed value of one part of a route's request, or `undefined` when the route has none. */
type RequestPart<
  Route extends RouteDefinition,
  Part extends "params" | "query" | "body",
> = RequestSchemas<Route>[Part] extends infer Schema extends z.ZodType
  ? z.output<Schema>
  : undefined;

/** A route's request, validated and parsed against its contract. */
export interface RouteInput<Route extends RouteDefinition> {
  readonly params: RequestPart<Route, "params">;
  readonly query: RequestPart<Route, "query">;
  readonly body: RequestPart<Route, "body">;
}

type DeclaredStatus<Route extends RouteDefinition> = keyof Route["responses"] & SuccessStatus;

/** One of the success answers the route's contract declares, with its body. */
export type RouteResult<Route extends RouteDefinition> = {
  readonly [Status in DeclaredStatus<Route>]: {
    readonly status: Status;
    readonly body: z.output<NonNullable<Route["responses"][Status]>>;
  };
}[DeclaredStatus<Route>];

/** Answers one route; an error it throws becomes a problem answer (see error-handler.ts). */
export type RouteHandler<Route extends RouteDefinition> = (
  input: RouteInput<Route>,
  context: RequestContext,
) => RouteResult<Route> | Promise<RouteResult<Route>>;

/** A handler whose route was checked where it was made, with {@link handle}. */
export type AnyRouteHandler = (
  input: { readonly params: unknown; readonly query: unknown; readonly body: unknown },
  context: RequestContext,
) => Promise<{ readonly status: SuccessStatus; readonly body: unknown }>;

/** Handlers by their route's `operationId`. */
export type RouteHandlers = Readonly<Record<string, AnyRouteHandler>>;

/**
 * Pairs a route with its handler, typed from the route's contract, keyed by its `operationId`:
 * spread the results into the handlers given to {@link registerRoutes}.
 */
export function handle<const Route extends RouteDefinition>(
  route: Route,
  handler: NoInfer<RouteHandler<Route>>,
): RouteHandlers {
  return { [route.operationId]: untypedHandler<Route>(handler) };
}

/** A route's typed handler as registration takes it; the route's own schemas parse its input. */
export function untypedHandler<Route extends RouteDefinition>(
  handler: RouteHandler<Route>,
): AnyRouteHandler {
  return async (input, context) =>
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Fastify parsed the input with this route's own schemas before the handler runs.
    handler(input as RouteInput<Route>, context);
}

/** Thrown at start when the routes and handlers don't match; the server then refuses to start. */
export class RouteRegistrationError extends Error {
  override readonly name = "RouteRegistrationError";
}

/** Fails closed on a route the server can't enforce. */
function assertRegistrable(
  route: RouteDefinition,
  moduleGuard: ModuleAccessGuard | undefined,
): void {
  const fail = (reason: string): never => {
    throw new RouteRegistrationError(
      `Route ${route.operationId} (${route.method} ${route.path}) ${reason}`,
    );
  };
  // Read as unknown: the checks are for routes the types would refuse.
  const path: unknown = route.path;
  if (typeof path !== "string" || !path.startsWith("/api/v1/"))
    fail("must have a path under /api/v1/");
  if (isModuleRoute(route)) {
    const access: unknown = route.access;
    if (!(moduleAccessLevels as readonly unknown[]).includes(access)) {
      fail(`of module ${route.module} needs view or edit access, not ${String(access)}`);
    }
    if (moduleGuard === undefined) fail(`of module ${route.module} has no module guard`);
    return;
  }
  if (!(accessLevels as readonly unknown[]).includes(route.access)) {
    fail(`has an unknown access level, not one of ${accessLevels.join(", ")}`);
  }
  if (route.recentSignIn === true && route.access === "public") {
    fail("needs a recent sign-in but is public");
  }
}

/** Why the caller may not call the route now, or undefined; a module route asks its guard. */
function refusalFor(
  route: RouteDefinition,
  caller: Caller | null,
  now: Date,
  moduleGuard: ModuleAccessGuard | undefined,
): HttpProblem | undefined {
  if (!isModuleRoute(route)) return accessRefusal(route, caller, now);
  if (moduleGuard === undefined) throw new Error(`Module route ${route.operationId} has no guard`);
  return moduleGuard.refusal(route, caller, now);
}

function inputOf(request: FastifyRequest): Parameters<AnyRouteHandler>[0] {
  return { params: request.params, query: request.query, body: request.body };
}

export interface RegisterRoutesOptions {
  /** The time the access guard checks a recent sign-in against. */
  readonly clock?: Clock;
  /** Guards the module routes; required when the table holds any. */
  readonly moduleGuard?: ModuleAccessGuard;
}

/**
 * Registers every route of `table` with its handler, by `operationId`, validating each request and
 * response against the route's zod schemas, and refusing a caller its `access` and `recentSignIn`
 * don't allow before anything else (for a module route, while its module is off too): the only way
 * a route reaches the app. Every route needs a
 * handler and every handler a route.
 */
export function registerRoutes(
  app: FastifyInstance,
  table: readonly RouteDefinition[],
  handlers: RouteHandlers,
  options: RegisterRoutesOptions = {},
): void {
  const clock = options.clock ?? systemClock;
  const { moduleGuard } = options;
  const operationIds = new Set(table.map((route) => route.operationId));
  if (operationIds.size !== table.length) {
    throw new RouteRegistrationError("Two routes of the table share an operationId");
  }
  const unknown = Object.keys(handlers).filter((operationId) => !operationIds.has(operationId));
  if (unknown.length > 0) {
    throw new RouteRegistrationError(`Handlers for no route of the table: ${unknown.join(", ")}`);
  }
  for (const route of table) assertRegistrable(route, moduleGuard);

  for (const route of table) {
    const handler = Object.hasOwn(handlers, route.operationId)
      ? handlers[route.operationId]
      : undefined;
    if (handler === undefined) {
      throw new RouteRegistrationError(`Route ${route.operationId} has no handler`);
    }
    const { params, query, body } = route.request ?? {};
    app.withTypeProvider<ZodTypeProvider>().route({
      method: route.method.toUpperCase(),
      url: route.path,
      schema: {
        ...(params === undefined ? {} : { params }),
        ...(query === undefined ? {} : { querystring: query }),
        ...(body === undefined ? {} : { body }),
        response: route.responses,
      },
      onRequest: async (request) => {
        const refusal = refusalFor(
          route,
          requestContextOf(request).caller,
          clock.now(),
          moduleGuard,
        );
        if (refusal !== undefined) throw refusal;
      },
      handler: async (request, reply) => {
        const result = await handler(inputOf(request), requestContextOf(request));
        return reply.code(result.status).send(result.body);
      },
    });
  }
}
