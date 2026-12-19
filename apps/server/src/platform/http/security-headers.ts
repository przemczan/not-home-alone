import helmet from "@fastify/helmet";
import type { FastifyInstance } from "fastify";

export interface SecurityHeadersOptions {
  /**
   * The origins outside the instance the web's pages load data and images from now, asked for
   * every answer: the modules' `contentSecurityOrigins`, such as a hosted map's. None by default.
   */
  readonly extraOrigins?: () => readonly string[];
}

/**
 * Only the instance's own scripts, styles and connections; no inline script or style. Images may
 * also be data URLs, as the QR code of a new authenticator app is an SVG the server draws. A
 * hosted map adds its provider's origins to `connect-src` and `img-src`, as MapLibre fetches the
 * style, tiles, fonts and sprites and draws the sprite sheets as images
 * (docs/location/maps.md#a-hosted-map); its worker stays the instance's own.
 */
function contentSecurityPolicy(extraOrigins: () => readonly string[]) {
  const withExtra =
    (...own: readonly string[]) =>
    (): string =>
      [...own, ...extraOrigins()].join(" ");
  return {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: [withExtra("'self'", "data:")],
      fontSrc: ["'self'"],
      connectSrc: [withExtra("'self'")],
      manifestSrc: ["'self'"],
      workerSrc: ["'self'"],
      formAction: ["'self'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
    },
  };
}

/** Helmet's security headers on every answer: API, static files, problems and 404s. */
export async function registerSecurityHeaders(
  app: FastifyInstance,
  options: SecurityHeadersOptions = {},
): Promise<void> {
  await app.register(helmet, {
    global: true,
    contentSecurityPolicy: contentSecurityPolicy(options.extraOrigins ?? (() => [])),
  });
}
