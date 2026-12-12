import { problemTypes } from "@nothomealone/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { HttpProblem } from "./problems.ts";

/** The header the web app sends with every API call; a cross-site form can't set it. */
export const REQUEST_HEADER = "x-nha-request";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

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
 * send through CORS, which the server never allows.
 */
export function registerRequestOriginCheck(
  app: FastifyInstance,
  options: RequestOriginOptions,
): void {
  app.addHook("onRequest", async (request) => {
    if (SAFE_METHODS.has(request.method) || !request.url.startsWith("/api/")) return;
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
