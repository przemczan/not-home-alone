import {
  isBinary,
  isNoContent,
  type BinaryBody,
  problemMediaType,
  problemSchema,
  problemTypes,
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

/** Request headers are always optional: a route reads them only when they are sent. */
type HeadersOf<Route extends RouteDefinition> = Route["request"] extends {
  readonly headers: infer Schema extends z.ZodType;
}
  ? { readonly headers?: z.input<Schema> }
  : { readonly headers?: never };

export type RouteInput<Route extends RouteDefinition> = PartOf<Route, "params"> &
  PartOf<Route, "query"> &
  HeadersOf<Route> &
  PartOf<Route, "body"> & {
    /** Ends the request when aborted; the call then throws the signal's reason. */
    readonly signal?: AbortSignal;
  };

/** The input may be left out when the route needs no params, query or body. */
type InputArgs<Route extends RouteDefinition> =
  Partial<RouteInput<Route>> extends RouteInput<Route>
    ? [input?: RouteInput<Route>]
    : [input: RouteInput<Route>];

/**
 * The parsed body of any success status the route declares; the bytes of a binary one, which a
 * page usually reads through a link, an `<img>` or a `<video>` instead.
 */
export type RouteOutput<Route extends RouteDefinition> = {
  [Status in keyof Route["responses"]]: Route["responses"][Status] extends z.ZodType
    ? z.output<Route["responses"][Status]>
    : Route["responses"][Status] extends BinaryBody
      ? Blob
      : never;
}[keyof Route["responses"]];

/** The server answered with an error status. */
export class ApiProblem extends Error {
  readonly problem: Problem;
  /** When to try again, by `Date.now()`, as the answer's `Retry-After` says; undefined without one. */
  readonly retryAt: number | undefined;

  constructor(problem: Problem, retryAt?: number) {
    super(problem.detail ?? problem.title);
    this.name = "ApiProblem";
    this.problem = problem;
    this.retryAt = retryAt;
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
  readonly headers?: unknown;
  readonly body?: unknown;
  readonly signal?: AbortSignal;
}

function recordOf(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function scalar(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  throw new TypeError("A path, query or header value must be a string, number or boolean.");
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

/** When a `Retry-After` header says to try again, by `Date.now()`: delay-seconds, or an HTTP date. */
function retryAtOf(response: Response): number | undefined {
  const value = response.headers.get("retry-after")?.trim();
  if (value === undefined || value === "") return undefined;
  if (/^\d+$/.test(value)) return Date.now() + Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : at;
}

/** The problem an error answer holds, or one made from its status when its body isn't one. */
export async function toProblem(response: Response): Promise<ApiProblem> {
  const mediaType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType === problemMediaType) {
    const parsed = problemSchema.safeParse(await readJson(response).catch(() => undefined));
    if (parsed.success) return new ApiProblem(parsed.data, retryAtOf(response));
  }
  // Not a problem body (a proxy's error page, say), so the status is all there is to report.
  const status = Math.min(Math.max(response.status, 400), 599);
  return new ApiProblem({
    type: "about:blank",
    title: response.statusText || "Request failed",
    status,
  });
}

/** The header the server asks of every request that changes something, against cross-site requests. */
export const requestHeader = { name: "X-NHA-Request", value: "1" } as const;

/**
 * Asks the member to confirm their password (`POST /api/v1/session/confirm`) when a route needs a
 * recent sign-in. Resolves true once they have, false when they decline.
 */
export type SignInConfirmer = () => Promise<boolean>;

let signInConfirmer: SignInConfirmer | undefined;
let confirmation: Promise<boolean> | undefined;

/**
 * Lets the shell ask for the member's password when a route answers `recent-sign-in-required`;
 * the request is then sent once more. Answers the function that takes the confirmer away again.
 */
export function setSignInConfirmer(confirmer: SignInConfirmer): () => void {
  signInConfirmer = confirmer;
  return () => {
    if (signInConfirmer === confirmer) signInConfirmer = undefined;
  };
}

/** Asks for the password once, however many requests need it at the same time. */
function confirmSignIn(): Promise<boolean> {
  const confirmer = signInConfirmer;
  if (confirmer === undefined) return Promise.resolve(false);
  confirmation ??= confirmer()
    .catch(() => false)
    .finally(() => {
      confirmation = undefined;
    });
  return confirmation;
}

function needsRecentSignIn(error: unknown): error is ApiProblem {
  return error instanceof ApiProblem && error.problem.type === problemTypes.recentSignInRequired;
}

async function send(route: RouteDefinition, request: UntypedInput): Promise<unknown> {
  const headers = new Headers({ Accept: "application/json" });
  for (const [name, value] of Object.entries(recordOf(request.headers))) {
    if (value !== undefined && value !== null) headers.set(name, scalar(value));
  }
  headers.set(requestHeader.name, requestHeader.value);
  const init: RequestInit = { method: route.method.toUpperCase(), headers };
  if (request.body !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(request.body);
  }

  if (request.signal !== undefined) init.signal = request.signal;

  let response: Response;
  try {
    response = await fetch(buildUrl(route.path, request), init);
  } catch (error) {
    request.signal?.throwIfAborted();
    throw new ServerUnreachable({ cause: error });
  }
  if (!response.ok) throw await toProblem(response);

  const declared = Object.entries(route.responses).find(
    ([status]) => Number(status) === response.status,
  )?.[1];
  if (declared === undefined) throw new Error(`Unexpected status ${String(response.status)}.`);
  if (isNoContent(declared)) return undefined;
  if (isBinary(declared)) return response.blob();
  return declared.parse(await readJson(response));
}

/**
 * Calls a route of the contract: typed input in, the parsed success body out. When the route needs
 * a recent sign-in, the member is asked for their password and the request is sent once more; if
 * they decline, the `recent-sign-in-required` problem is thrown as it came.
 */
export async function callRoute<const Route extends RouteDefinition>(
  route: Route,
  ...[input]: InputArgs<Route>
): Promise<RouteOutput<Route>> {
  const request: UntypedInput = input ?? {};
  let output: unknown;
  try {
    output = await send(route, request);
  } catch (error) {
    if (!needsRecentSignIn(error) || !(await confirmSignIn())) throw error;
    output = await send(route, request);
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- parsed by the route's own schema for the status.
  return output as RouteOutput<Route>;
}
