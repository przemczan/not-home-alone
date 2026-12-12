/**
 * The app cache's names and the precache's shape, shared by the build (precache.ts) and the
 * service worker; free of worker and Node APIs so both sides and the unit tests can use them.
 */

/** Every cache the app's service worker makes starts with this; others aren't ours to delete. */
export const APP_CACHE_PREFIX = "nha-app-";

/** The files one build precaches, by their URL path, and a hash of them that names its cache. */
export interface Precache {
  readonly version: string;
  readonly files: readonly string[];
}

/**
 * The global service-worker.ts reads its precache from; the build plugin replaces it in the built
 * worker with the build's own list.
 */
export const PRECACHE_PLACEHOLDER = "NHA_PRECACHE";

/** The cache one build's files are precached in; `version` is the hash of those files. */
export function appCacheName(version: string): string {
  return `${APP_CACHE_PREFIX}${version}`;
}

/** Whether `name` is an earlier build's cache, which the current worker deletes when it activates. */
export function isStaleAppCache(name: string, currentCache: string): boolean {
  return name.startsWith(APP_CACHE_PREFIX) && name !== currentCache;
}
