import helmet from "@fastify/helmet";
import type { FastifyInstance } from "fastify";

/**
 * Only the instance's own scripts, styles and connections; no inline script or style. Images may
 * also be data URLs, as the QR code of a new authenticator app is an SVG the server draws.
 */
const contentSecurityPolicy = {
  useDefaults: false,
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    imgSrc: ["'self'", "data:"],
    fontSrc: ["'self'"],
    connectSrc: ["'self'"],
    manifestSrc: ["'self'"],
    workerSrc: ["'self'"],
    formAction: ["'self'"],
    baseUri: ["'self'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
  },
};

/** Helmet's security headers on every answer: API, static files, problems and 404s. */
export async function registerSecurityHeaders(app: FastifyInstance): Promise<void> {
  await app.register(helmet, { global: true, contentSecurityPolicy });
}
