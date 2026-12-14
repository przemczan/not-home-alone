/**
 * The service worker's routing decisions, kept free of worker APIs so they can be unit-tested.
 * service-worker.ts acts on them.
 */

/** The page every navigation falls back to offline: the client router takes it from there. */
export const APP_INDEX = "/index.html";

/** How long a navigation waits for the network before it answers the cached app. */
export const NAVIGATION_TIMEOUT_MS = 3000;

/**
 * - `network-first`: a navigation, answered by the network so a new build arrives with it, and
 *   by the cached `index.html` when the network fails or is too slow.
 * - `cache-first`: a file of the build, which the worker precached.
 * - `pass-through`: the worker doesn't answer it at all, as if there were no worker.
 */
export type Route = "network-first" | "cache-first" | "pass-through";

/** What the worker knows of a request, as `Request` gives it. */
export interface RequestFacts {
  readonly url: string;
  readonly method: string;
  readonly mode: RequestMode;
}

/** How the worker answers a request from a page of `origin`, given the paths it precached. */
export function routeFor(
  request: RequestFacts,
  origin: string,
  precached: ReadonlySet<string>,
): Route {
  if (request.method !== "GET") return "pass-through";
  const url = new URL(request.url);
  if (url.origin !== origin) return "pass-through";
  // The API is never answered from a cache: it carries member data, and an answer must be live.
  // Offline data is the page's: the shopping list keeps its offline copy and outbox in the page's
  // IndexedDB (src/api/offline/, docs/live-updates/decisions/0007-shopping-list-offline-queue.md),
  // so API calls pass through the worker untouched even offline.
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return "pass-through";
  if (request.mode === "navigate") return "network-first";
  return precached.has(url.pathname) ? "cache-first" : "pass-through";
}
