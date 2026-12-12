import { problemTypes } from "@nothomealone/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { problem, sendProblem } from "./problems.ts";
import { APP_INSTALL_FILES, sendWebIndex } from "./static-web.ts";

/**
 * Whether the request may get the web app's `index.html`: a GET or HEAD for a path the client
 * router may own. Not an API path, not a missing hashed asset, which is a stale build that HTML
 * would only hide, and not a missing manifest or service worker.
 */
function isClientRoute(request: FastifyRequest): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const path = request.url.split("?", 1)[0] ?? "";
  return !isUnder(path, "/api") && !isUnder(path, "/assets") && !APP_INSTALL_FILES.includes(path);
}

function isUnder(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Unknown paths get a 404 problem, except client routes while the web app is served. */
export function registerNotFound(app: FastifyInstance, options: { readonly web: boolean }): void {
  app.setNotFoundHandler(async (request, reply) => {
    if (options.web && isClientRoute(request)) return sendWebIndex(reply);
    return sendProblem(reply, problem(404, problemTypes.notFound));
  });
}
