import {
  problemMediaType,
  problemSchema,
  type Problem,
  type RouteDefinition,
} from "@nothomealone/contracts";
import type { z } from "zod";

type RequestPart = "params" | "query" | "body";

/** A request part is required when the route declares its schema, and absent otherwise. */
type PartOf<Route extends RouteDefinition, Part extends RequestPart> = Route["request"] extends {
  readonly [P in Part]: infer Schema extends z.ZodType;
}
  ? { readonly [P in Part]: z.input<Schema> }
  : { readonly [P in Part]?: never };

export type RouteInput<Route extends RouteDefinition> = PartOf<Route, "params"> &
  PartOf<Route, "query"> &
  PartOf<Route, "body">;

/** The input may be left out when the route needs no params, query or body. */
type InputArgs<Route extends RouteDefinition> =
  Partial<RouteInput<Route>> extends RouteInput<Route>
    ? [input?: RouteInput<Route>]
    : [input: RouteInput<Route>];

/** The parsed body of any success status the route declares. */
export type RouteOutput<Route extends RouteDefinition> = {
  [Status in keyof Route["responses"]]: Route["responses"][Status] extends z.ZodType
    ? z.output<Route["responses"][Status]>
    : never;
}[keyof Route["responses"]];

/** The server answered with an error status. */
export class ApiProblem extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail ?? problem.title);
    this.name = "ApiProblem";
    this.problem = problem;
  }

  get status(): number {
    return this.problem.status;
  }
}

/** No answer arrived at all: the server is down or the network is. */
export class ServerUnreachable extends Error {
  constructor(options?: ErrorOptions) {
    super("The server could not be reached.", options);
    this.name = "ServerUnreachable";
  }
}

interface UntypedInput {
  readonly params?: unknown;
  readonly query?: unknown;
  readonly body?: unknown;
}

function recordOf(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function scalar(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  throw new TypeError("A path or query value must be a string, number or boolean.");
}

function buildUrl(path: string, input: UntypedInput): string {
  const params = recordOf(input.params);
  const url = path.replaceAll(/:([A-Za-z0-9_]+)/g, (_match, name: string) => {
    const value = params[name];
    if (value === undefined || value === null) {
      throw new TypeError(`Missing path parameter "${name}".`);
    }
    return encodeURIComponent(scalar(value));
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(recordOf(input.query))) {
    if (value === undefined || value === null) continue;
    for (const item of Array.isArray(value) ? (value as unknown[]) : [value]) {
      search.append(key, scalar(item));
    }
  }
  const text = search.toString();
  return text === "" ? url : `${url}?${text}`;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  return text === "" ? undefined : (JSON.parse(text) as unknown);
}

async function toProblem(response: Response): Promise<ApiProblem> {
  const mediaType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType === problemMediaType) {
    const parsed = problemSchema.safeParse(await readJson(response).catch(() => undefined));
    if (parsed.success) return new ApiProblem(parsed.data);
  }
  // Not a problem body (a proxy's error page, say), so the status is all there is to report.
  const status = Math.min(Math.max(response.status, 400), 599);
  return new ApiProblem({
    type: "about:blank",
    title: response.statusText || "Request failed",
    status,
  });
}

/** Calls a route of the contract: typed input in, the parsed success body out. */
export async function callRoute<const Route extends RouteDefinition>(
  route: Route,
  ...[input]: InputArgs<Route>
): Promise<RouteOutput<Route>> {
  const request: UntypedInput = input ?? {};
  const headers = new Headers({ Accept: "application/json" });
  const init: RequestInit = { method: route.method.toUpperCase(), headers };
  if (request.body !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(request.body);
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(route.path, request), init);
  } catch (error) {
    throw new ServerUnreachable({ cause: error });
  }
  if (!response.ok) throw await toProblem(response);

  const schema = (route.responses as Readonly<Record<number, z.ZodType | undefined>>)[
    response.status
  ];
  if (schema === undefined) throw new Error(`Unexpected status ${String(response.status)}.`);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the schema is the route's own for this status.
  return schema.parse(await readJson(response)) as RouteOutput<Route>;
}
