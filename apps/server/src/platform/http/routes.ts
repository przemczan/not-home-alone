import { Readable } from "node:stream";
import {
  accessLevels,
  isBinary,
  isJsonResponse,
  isModuleRoute,
  moduleAccessLevels,
  problemTypes,
  unversionedPaths,
  type BinaryBody,
  type NoContent,
  type RouteDefinition,
  type StreamBody,
  type SuccessStatus,
} from "@nothomealone/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { systemClock, type Clock } from "../clock.ts";
import { accessRefusal, notForConnections, type ModuleAccessGuard } from "./access-guard.ts";
import { HttpProblem } from "./problems.ts";
import { requestContextOf, type RequestContext } from "./request-context.ts";

declare module "fastify" {
  interface FastifyContextConfig {
    /** The media type of a stream route's body, which reaches its handler unread. */
    readonly streamBody?: string;
    /** The route takes a form another site's page posts, such as an SSO provider's answer. */
    readonly crossSiteForm?: true;
  }
}

type RequestSchemas<Route extends RouteDefinition> = NonNullable<Route["request"]>;

/** The parsed value of one part of a route's request, or `undefined` when the route has none. */
type RequestPart<
  Route extends RouteDefinition,
  Part extends "params" | "query" | "headers" | "body",
> = RequestSchemas<Route>[Part] extends infer Schema extends z.ZodType
  ? z.output<Schema>
  : undefined;

/** The body as the handler gets it: parsed JSON, or the unread request for a stream route. */
type BodyInput<Route extends RouteDefinition> = RequestSchemas<Route>["stream"] extends StreamBody
  ? Readable
  : RequestPart<Route, "body">;

/** A route's request, validated and parsed against its contract. */
export interface RouteInput<Route extends RouteDefinition> {
  readonly params: RequestPart<Route, "params">;
  readonly query: RequestPart<Route, "query">;
  /** The headers the route declares, parsed; the others are there too, unparsed. */
  readonly headers: RequestPart<Route, "headers">;
  readonly body: BodyInput<Route>;
}

type DeclaredStatus<Route extends RouteDefinition> = keyof Route["responses"] & SuccessStatus;

/**
 * The body of a declared status: none for {@link NoContent}. A {@link BinaryBody} status has no
 * result of its own: the handler sends it on the reply.
 */
type ResultBody<Response> = Response extends NoContent
  ? { readonly body?: never }
  : Response extends z.ZodType
    ? { readonly body: z.output<Response> }
    : never;

/** Whether one of the route's statuses answers bytes. */
type HasBinaryResponse<Route extends RouteDefinition> = {
  [Status in keyof Route["responses"]]: Route["responses"][Status] extends BinaryBody
    ? Status
    : never;
}[keyof Route["responses"]] extends never
  ? false
  : true;

/** The headers a declared status answers with, when the route declares any for it. */
type ResultHeaders<Route extends RouteDefinition, Status extends SuccessStatus> = NonNullable<
  Route["responseHeaders"]
>[Status] extends infer Schema extends z.ZodObject
  ? { readonly headers: z.output<Schema> }
  : { readonly headers?: never };

/**
 * One of the success answers the route's contract declares, with its body and headers; for a route
 * that answers bytes, also the reply the handler sent them on.
 */
export type RouteResult<Route extends RouteDefinition> =
  | {
      readonly [Status in DeclaredStatus<Route>]: { readonly status: Status } & ResultBody<
        Route["responses"][Status]
      > &
        ResultHeaders<Route, Status>;
    }[DeclaredStatus<Route>]
  | (HasBinaryResponse<Route> extends true ? FastifyReply : never);

/**
 * The request and reply themselves, for a route that answers bytes: its handler streams them on
 * the reply and returns it. Other handlers leave them alone.
 */
export interface HttpExchange {
  readonly request: FastifyRequest;
  readonly reply: FastifyReply;
}

/** Answers one route; an error it throws becomes a problem answer (see error-handler.ts). */
export type RouteHandler<Route extends RouteDefinition> = (
  input: RouteInput<Route>,
  context: RequestContext,
  exchange: HttpExchange,
) => RouteResult<Route> | Promise<RouteResult<Route>>;

/** A handler whose route was checked where it was made, with {@link handle}. */
export type AnyRouteHandler = (
  input: {
    readonly params: unknown;
    readonly query: unknown;
    readonly headers: unknown;
    readonly body: unknown;
  },
  context: RequestContext,
  exchange: HttpExchange,
) => Promise<RouteAnswer | FastifyReply>;

/** A handler's answer, which registration sends. */
interface RouteAnswer {
  readonly status: SuccessStatus;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, unknown>>;
}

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
  return async (input, context, exchange) =>
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Fastify parsed the input with this route's own schemas before the handler runs.
    handler(input as RouteInput<Route>, context, exchange);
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
  const isVersioned = typeof path === "string" && path.startsWith("/api/v1/");
  const isUnversioned = (unversionedPaths as readonly unknown[]).includes(path);
  if (!isVersioned && !isUnversioned) {
    fail(`must have a path under /api/v1/ or be one of ${unversionedPaths.join(", ")}`);
  }
  if (isModuleRoute(route)) {
    if (!isVersioned) fail(`of module ${route.module} must have a path under /api/v1/`);
    const access: unknown = route.access;
    if (!(moduleAccessLevels as readonly unknown[]).includes(access)) {
      fail(
        `of module ${route.module} needs view, edit or admin access, or secret-link on a GET, not ${String(access)}`,
      );
    }
    if (access === "secret-link" && route.method !== "get") {
      fail(`of module ${route.module} has secret-link access, which only a GET may have`);
    }
    if (access === "secret-link" && route.appOnly === true) {
      fail(`of module ${route.module} is app only, which a secret link can't be`);
    }
    if (route.openToConnections === true && (access !== "view" || route.appOnly === true)) {
      fail(`of module ${route.module} is open to connections, which only a view route may be`);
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

/**
 * Why the request's member or integration session may not call the route now, or undefined; a module
 * route asks its guard. An integration session is refused every route not opened to it, the public
 * ones included.
 */
function refusalFor(
  route: RouteDefinition,
  { caller, connection }: Pick<RequestContext, "caller" | "connection">,
  now: Date,
  moduleGuard: ModuleAccessGuard | undefined,
): HttpProblem | undefined {
  if (!isModuleRoute(route)) {
    if (connection === null) return accessRefusal(route, caller, now);
    return route.access === "connection" ? undefined : notForConnections();
  }
  if (moduleGuard === undefined) throw new Error(`Module route ${route.operationId} has no guard`);
  return connection === null
    ? moduleGuard.refusal(route, caller, now)
    : moduleGuard.connectionRefusal(route, connection);
}

/**
 * The context the handler gets: with no caller on a `secret-link` route, so nothing downstream
 * treats its request as signed in, even when it came with a session cookie.
 */
function handlerContextOf(route: RouteDefinition, request: FastifyRequest): RequestContext {
  const context = requestContextOf(request);
  return isModuleRoute(route) && route.access === "secret-link"
    ? { ...context, caller: null }
    : context;
}

function inputOf(request: FastifyRequest): Parameters<AnyRouteHandler>[0] {
  return {
    params: request.params,
    query: request.query,
    headers: request.headers,
    body: request.body,
  };
}

/**
 * Refuses a stream route's request unless it has the route's media type and its body came through
 * unread: a body another parser read, such as JSON, isn't the stream.
 */
function assertStreamBody(request: FastifyRequest, stream: StreamBody): void {
  const mediaType = request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (mediaType === stream.mediaType && request.body instanceof Readable) return;
  throw new HttpProblem(415, problemTypes.unsupportedMediaType, {
    detail: `The body must be ${stream.mediaType}.`,
  });
}

/**
 * Lets a stream route's body through unread, so no body limit applies to it; any other route
 * refuses the media type. Added once per app, for every stream route of every table.
 */
function addStreamParser(app: FastifyInstance, mediaType: string): void {
  if (app.hasContentTypeParser(mediaType)) return;
  app.addContentTypeParser(mediaType, (request, payload, done) => {
    if (request.routeOptions.config.streamBody === mediaType) done(null, payload);
    else done(new HttpProblem(415, problemTypes.unsupportedMediaType), undefined);
  });
}

/** A header's value as sent: numbers in decimal, absent values left out. */
function headerValues(headers: Readonly<Record<string, unknown>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers)
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => [name, String(value)]),
  );
}

/**
 * The body schema Fastify validates with. Fastify hands the validator `null` for a request with no
 * body, so a body the route lets be left out, such as one added after the route was released, takes
 * `null` as left out too.
 */
function bodyValidator(body: z.ZodType): z.ZodType {
  if (!body.safeParse(undefined).success) return body;
  return z.union([z.null().transform(() => undefined), body]);
}

/** The response schemas Fastify serializes with: those of the statuses with a JSON body. */
function bodySchemas(route: RouteDefinition): Record<string, z.ZodType> {
  return Object.fromEntries(
    Object.entries(route.responses).filter((entry): entry is [string, z.ZodType] =>
      isJsonResponse(entry[1]),
    ),
  );
}

/**
 * The methods a route answers. A GET that answers bytes answers HEAD itself, so its handler can
 * give the headers without opening them, where Fastify's own HEAD would run the GET and send a
 * `Content-Length` of 0.
 */
function methodsOf(route: RouteDefinition): string[] {
  const method = route.method.toUpperCase();
  const answersBytes = Object.values(route.responses).some((response) => isBinary(response));
  return method === "GET" && answersBytes ? ["GET", "HEAD"] : [method];
}

/**
 * Whether the handler answered by itself. A Fastify reply is thenable, so an async handler that
 * returns it resolves to `undefined` rather than to the reply: `reply.sent` tells that case too.
 */
function isSentReply(
  answer: RouteAnswer | FastifyReply | undefined,
  reply: FastifyReply,
): answer is FastifyReply | undefined {
  return answer === reply || (answer === undefined && reply.sent);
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
    const { params, query, headers, body, stream } = route.request ?? {};
    if (stream !== undefined) addStreamParser(app, stream.mediaType);
    const methods = methodsOf(route);
    app.withTypeProvider<ZodTypeProvider>().route({
      method: methods,
      url: route.path,
      // Fastify's own HEAD of a GET would clash with one the route answers itself.
      ...(methods.includes("HEAD") ? { exposeHeadRoute: false } : {}),
      config: {
        ...(stream === undefined ? {} : { streamBody: stream.mediaType }),
        ...(route.crossSiteForm === true ? { crossSiteForm: true } : {}),
      },
      schema: {
        ...(params === undefined ? {} : { params }),
        ...(query === undefined ? {} : { querystring: query }),
        // Loose, as Fastify puts the parsed headers in place of the request's own.
        ...(headers === undefined ? {} : { headers: headers.loose() }),
        ...(body === undefined ? {} : { body: bodyValidator(body) }),
        response: bodySchemas(route),
      },
      onRequest: async (request) => {
        const refusal = refusalFor(route, requestContextOf(request), clock.now(), moduleGuard);
        if (refusal !== undefined) throw refusal;
      },
      ...(stream === undefined
        ? {}
        : {
            preValidation: async (request: FastifyRequest) => {
              assertStreamBody(request, stream);
            },
          }),
      handler: async (request, reply) => {
        const result = await handler(inputOf(request), handlerContextOf(route, request), {
          request,
          reply,
        });
        if (isSentReply(result, reply)) return reply;
        if (result.headers !== undefined) void reply.headers(headerValues(result.headers));
        void reply.code(result.status);
        return result.body === undefined ? reply.send() : reply.send(result.body);
      },
    });
  }
}
