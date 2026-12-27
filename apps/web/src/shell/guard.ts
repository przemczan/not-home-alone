import type { Session } from "@nothomealone/contracts";

export const setupPath = "/setup";
export const signInPath = "/sign-in";
export const joinPath = "/join";
/** Opening an email confirmation link, signed in or not. */
export const confirmEmailPath = "/confirm-email";
export const newPasswordPath = "/account/new-password";
/** Confirming the native app's sign-in: signed in only, so signing in comes back to it. */
export const appSignInPath = "/app-sign-in";
/** Letting an assistant connect: signed in only, as the app's sign-in is. */
export const connectAssistantPath = "/connect-assistant";

/** Where a page leads when the caller may not see it yet. */
export type GuardRedirect =
  | { readonly to: typeof setupPath }
  | { readonly to: typeof newPasswordPath }
  | { readonly to: typeof signInPath; readonly next: string | undefined };

/** The pages a signed-out caller may open. */
const publicPaths: readonly string[] = [signInPath, setupPath, joinPath, confirmEmailPath];

/**
 * Before the first admin is set up every page leads to set-up; signed out, every page but sign-in,
 * set-up, joining and confirming an email leads to sign-in, which comes back to the page
 * afterwards. A member signed in with a one-time password reaches only the page that replaces it,
 * until they have.
 *
 * @param pathname - the page's path; `href` is the same with its search and hash.
 */
export function guardRedirect(
  session: Session,
  pathname: string,
  href: string,
): GuardRedirect | undefined {
  if (session.signedIn) {
    if (session.member.passwordChangeRequired) {
      return pathname === newPasswordPath ? undefined : { to: newPasswordPath };
    }
    return undefined;
  }
  if (session.needsSetup) return pathname === setupPath ? undefined : { to: setupPath };
  if (publicPaths.includes(pathname)) return undefined;
  return { to: signInPath, next: href === "/" ? undefined : href };
}
