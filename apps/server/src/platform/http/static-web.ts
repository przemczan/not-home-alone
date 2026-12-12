import { isAbsolute, relative, sep } from "node:path";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance, FastifyReply } from "fastify";

export const IMMUTABLE = "public, max-age=31536000, immutable";
export const NO_CACHE = "no-cache";
const INDEX = "index.html";

/**
 * The files that make the web app installable, at fixed unhashed paths: revalidated like
 * `index.html`, so a new build's manifest and service worker arrive at once, and never answered
 * with `index.html` when missing, which the browser would take for a broken manifest or worker.
 */
export const APP_INSTALL_FILES: readonly string[] = ["/manifest.webmanifest", "/service-worker.js"];

/** Vite's content-hashed build output, which never changes under the same name. */
function isHashedAsset(webRoot: string, file: string): boolean {
  const path = relative(webRoot, file);
  return !isAbsolute(path) && path.startsWith(`assets${sep}`);
}

/**
 * Serves the built web app from `webRoot`: hashed assets cached for a year, everything else
 * revalidated, no directory listings or dotfiles. The content types come from the file names,
 * `application/manifest+json` for the manifest among them. A file that isn't there goes to the
 * not-found handler, which answers `index.html` for the client router (see not-found.ts).
 */
export async function registerStaticWeb(app: FastifyInstance, webRoot: string): Promise<void> {
  await app.register(fastifyStatic, {
    root: webRoot,
    prefix: "/",
    wildcard: true,
    index: [INDEX],
    list: false,
    redirect: false,
    dotfiles: "ignore",
    serveDotFiles: false,
    cacheControl: false,
    etag: true,
    lastModified: true,
    setHeaders: (reply, file) => {
      reply.header("cache-control", isHashedAsset(webRoot, file) ? IMMUTABLE : NO_CACHE);
    },
  });
}

/** Answers the web app's `index.html`, for a path its client router handles. */
export function sendWebIndex(reply: FastifyReply): FastifyReply {
  return reply.code(200).header("cache-control", NO_CACHE).sendFile(INDEX);
}
