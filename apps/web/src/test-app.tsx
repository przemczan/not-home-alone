import {
  problemMediaType,
  type Family,
  type SecondFactorPending,
  type Session,
} from "@nothomealone/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { vi } from "vitest";
import type { LiveUpdatesClientFactory, LiveUpdatesConnection } from "./api/live-updates-client.ts";
import { createAppRouter } from "./router.tsx";
import { i18n } from "./shell/i18n.ts";
import type { WebSurface } from "./shell/surfaces.ts";

/** A request the fake server received. */
export interface ApiCall {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly body: unknown;
  readonly headers: Headers;
}

/** Answers a request: a JSON body (status 200), or a whole Response. */
type Handler = (call: ApiCall) => unknown;

/** The fake server's routes, by method and path, e.g. `"POST /api/v1/session"`. */
export type ApiRoutes = Readonly<Record<string, Handler>>;

export const signedOut = (
  needsSetup = false,
  secondFactorPending: SecondFactorPending | null = null,
): Session => ({ signedIn: false, needsSetup, secondFactorPending });

export const signedInAs = (
  member: Partial<Extract<Session, { signedIn: true }>["member"]> = {},
  family: Family = { name: null, timeZone: "Europe/Warsaw" },
): Session => ({
  signedIn: true,
  member: {
    id: "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e",
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    language: null,
    colour: "teal",
    customColour: null,
    avatarUrl: null,
    passwordChangeRequired: false,
    secondFactorEnrolmentRequired: false,
    recoveryCodesRequired: false,
    ...member,
  },
  sharedDevice: false,
  recentSignInUntil: "2026-12-12T10:00:00.000Z",
  family,
});

export function problem(type: string, status: number, extra: object = {}): Response {
  return new Response(JSON.stringify({ type, title: "Problem", status, ...extra }), {
    status,
    headers: { "content-type": problemMediaType },
  });
}

/** Stands in for the server; answers the instance in English unless told otherwise. */
export function stubApi(routes: ApiRoutes) {
  const calls: ApiCall[] = [];
  const all: ApiRoutes = {
    "GET /api/v1/instance": () => ({ defaultLanguage: "en", demoMode: false }),
    ...routes,
  };
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, "http://localhost");
    const text = typeof init.body === "string" ? init.body : undefined;
    const call: ApiCall = {
      method: init.method ?? "GET",
      path: url.pathname,
      query: url.searchParams,
      body: text === undefined ? undefined : (JSON.parse(text) as unknown),
      headers: new Headers(init.headers),
    };
    calls.push(call);
    const handler = all[`${call.method} ${call.path}`];
    if (handler === undefined) return problem("/problems/not-found", 404);
    const answer = await handler(call);
    return answer instanceof Response ? answer : Response.json(answer);
  });
  return calls;
}

/** A live-updates client that never opens a socket: the app's tests have no server to reach. */
const quietLiveUpdates = (): LiveUpdatesConnection => ({
  start: () => undefined,
  stop: () => undefined,
  subscribe: () => undefined,
});

/**
 * Renders the whole app at a path, with a fresh cache and the fake server `stubApi` set up, and
 * the given web surfaces instead of the app's own. Its live updates stay quiet unless a test gives
 * a client of its own, through which it plays the server.
 */
export function renderApp(
  path: string,
  surfaces: readonly WebSurface[] = [],
  createLiveUpdatesClient: LiveUpdatesClientFactory = quietLiveUpdates,
) {
  const router = createAppRouter({
    surfaces,
    history: createMemoryHistory({ initialEntries: [path] }),
    createLiveUpdatesClient,
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
  const user = userEvent.setup();
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return { router, queryClient, user };
}
