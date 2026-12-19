import { realpathSync } from "node:fs";
import { extname, isAbsolute, join, relative, sep } from "node:path";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";

/** Where the map's fonts and sprites are served, outside `/api` like the web app's files. */
export const MAP_ASSETS_PREFIX = "/map-assets";

/**
 * A day, revalidated after by ETag and Last-Modified: the names stay the same from one release to
 * the next while a release may bring new files under them, so they aren't immutable.
 */
export const MAP_ASSETS_CACHE = "public, max-age=86400";

/** MapLibre's glyph ranges are protocol buffers, which the file-name types don't know. */
const contentTypes: Readonly<Record<string, string>> = {
  ".pbf": "application/x-protobuf",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
};

/**
 * Serves the family map's fonts and sprites from `folder` (docs/location/maps.md#the-map-file),
 * without sign-in: they are public data, the same in every release, and MapLibre fetches them
 * without the session. GET and HEAD only, no listings or dotfiles; a file whose real path, its
 * symbolic links followed, leaves the folder is answered as missing. A missing file is the
 * platform's 404 problem (not-found.ts keeps the web app's `index.html` off these paths).
 */
export async function registerMapAssets(app: FastifyInstance, folder: string): Promise<void> {
  await app.register(fastifyStatic, {
    root: folder,
    prefix: `${MAP_ASSETS_PREFIX}/`,
    // The web app's registration adds `reply.sendFile`; this one mustn't add it again.
    decorateReply: false,
    // A server run from the checkout before `pnpm map-assets`, or a test's, has no folder: its
    // map shows no labels or icons, and each request answers 404, so no warning at start.
    suppressWarning: true,
    wildcard: true,
    index: false,
    list: false,
    redirect: false,
    dotfiles: "ignore",
    serveDotFiles: false,
    cacheControl: false,
    etag: true,
    lastModified: true,
    allowedPath: (pathName) => staysInside(folder, pathName),
    setHeaders: (reply, file) => {
      reply.header("cache-control", MAP_ASSETS_CACHE);
      const type = contentTypes[extname(file).toLowerCase()];
      if (type !== undefined) reply.header("content-type", type);
    },
  });
}

/**
 * Whether the file's real path lies inside the folder's: the font stacks share files by relative
 * symbolic links, which are followed, and nothing may lead out. A path that doesn't resolve, a
 * missing file or a broken link, is refused, which answers 404 as missing.
 */
function staysInside(folder: string, pathName: string): boolean {
  try {
    const root = realpathSync(folder);
    const file = realpathSync(join(folder, pathName));
    const path = relative(root, file);
    return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
  } catch {
    return false;
  }
}
