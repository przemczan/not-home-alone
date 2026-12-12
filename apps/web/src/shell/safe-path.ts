const origin = "https://app.invalid";

/**
 * The path to go to after signing in: `next` when it is a path of this app, else the home page.
 * Only a single leading slash counts, so `//elsewhere.example` and `/\elsewhere.example`, which a
 * browser reads as another site, never lead away.
 */
export function safeNextPath(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//")) return "/";
  // A URL parser drops tabs and line breaks, which could make `/<tab>/elsewhere.example` of it.
  if (next.includes("\\") || /[\t\n\r]/.test(next)) return "/";
  try {
    const url = new URL(next, origin);
    if (url.origin !== origin) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
