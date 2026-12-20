import { appSignInRoutes, problemTypes } from "@nothomealone/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { HttpProblem } from "./problems.ts";
import { sessionTransportOf } from "./session-credential.ts";

/** The header the web app sends with every API call; a cross-site form can't set it. */
export const REQUEST_HEADER = "x-nha-request";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The native app's sign-in calls, which carry no cookie, no session yet and no browser origin: a
 * page of another site gains nothing by sending them, as only the app holds the PKCE verifier of
 * the code it swaps, and a Google ID token for the publisher's client is the account picker's
 * alone. A nonce it asks for is of no use without such a token. A passkey's answer is signed by
 * the member's authenticator for the origin that asked, which no page of another site can get
 * signed for the instance's, and the options it asks for are of no use without one.
 */
const APP_PATHS: ReadonlySet<string> = new Set([
  appSignInRoutes.exchangeAppSignInCode.path,
  appSignInRoutes.issueGoogleSignInNonce.path,
  appSignInRoutes.signInWithGoogleAccount.path,
  appSignInRoutes.startAppPasskeySignIn.path,
  appSignInRoutes.signInAppWithPasskey.path,
]);

type Headers = FastifyRequest["headers"];

/**
 * Whether a request comes from the instance's own pages: its `Origin` is the instance's, or the
 * browser marks it `Sec-Fetch-Site: same-origin`. Also for the live-updates socket's upgrade,
 * which a browser makes cross-site as readily as a POST.
 *
 * @param expectedOrigin - `PUBLIC_ORIGIN`, as `https://home.example.org`.
 */
export function isSameOrigin(headers: Headers, expectedOrigin: string): boolean {
  // Sec-Fetch-Site is set by the browser alone, so a page can't forge it; it also covers an
  // instance reached by another address than PUBLIC_ORIGIN, such as its LAN IP.
  return headers.origin === expectedOrigin || headers["sec-fetch-site"] === "same-origin";
}

export interface RequestOriginOptions {
  /** Where members reach the instance, from `instanceOrigin()`. */
  readonly origin: string;
}

/**
 * Refuses a data-changing API request from another site with 403: it needs a same-origin
 * {@link isSameOrigin} and the {@link REQUEST_HEADER} header, which a page of another site can only
 * send through CORS, which the server never allows. A request with an `Authorization: Bearer`
 * header, the native app's, needs neither: a browser never adds a bearer header by itself, and a
 * page of another site could only set it through CORS too. Another scheme, such as a proxy's
 * `Basic` credentials, which a browser does send by itself, is checked as a cookie request. A
 * route that takes another site's form (`crossSiteForm`), such as an SSO provider's posted answer,
 * needs neither: its handler reads no cookie.
 */
export function registerRequestOriginCheck(
  app: FastifyInstance,
  options: RequestOriginOptions,
): void {
  app.addHook("onRequest", async (request) => {
    if (SAFE_METHODS.has(request.method) || !request.url.startsWith("/api/")) return;
    if (sessionTransportOf(request.headers) === "bearer" || APP_PATHS.has(pathOf(request.url))) {
      return;
    }
    if (request.routeOptions.config.crossSiteForm === true) return;
    if (!isSameOrigin(request.headers, options.origin)) {
      throw new HttpProblem(403, problemTypes.forbidden, {
        detail: "The request does not come from this instance's own pages.",
      });
    }
    if (request.headers[REQUEST_HEADER] !== "1") {
      throw new HttpProblem(403, problemTypes.forbidden, {
        detail: `The request lacks the ${REQUEST_HEADER} header.`,
      });
    }
  });
}

function pathOf(url: string): string {
  const query = url.indexOf("?");
  return query === -1 ? url : url.slice(0, query);
}
