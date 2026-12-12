import type { Session } from "@nothomealone/contracts";

export const setupPath = "/setup";
export const signInPath = "/sign-in";

/** Where a page leads when the caller may not see it yet. */
export type GuardRedirect =
  | { readonly to: typeof setupPath }
  | { readonly to: typeof signInPath; readonly next: string | undefined };

/**
 * Before the first admin is set up every page leads to set-up; signed out, every page but sign-in
 * and set-up leads to sign-in, which comes back to the page afterwards.
 *
 * @param pathname - the page's path; `href` is the same with its search and hash.
 */
export function guardRedirect(
  session: Session,
  pathname: string,
  href: string,
): GuardRedirect | undefined {
  if (session.signedIn) return undefined;
  if (session.needsSetup) return pathname === setupPath ? undefined : { to: setupPath };
  if (pathname === signInPath || pathname === setupPath) return undefined;
  return { to: signInPath, next: href === "/" ? undefined : href };
}
