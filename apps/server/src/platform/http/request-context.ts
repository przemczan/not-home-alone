import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from "fastify";

/** What a route handler knows about the request it answers, besides its input. */
export interface RequestContext {
  /** The family whose data the request reads and changes (0010-family-key.md). */
  readonly familyId: string;
  /** The request's logger, which tags each line with the request's id. */
  readonly log: FastifyBaseLogger;
}

declare module "fastify" {
  interface FastifyRequest {
    requestContext: RequestContext | null;
  }
}

export interface RequestContextOptions {
  /** The instance's one family, which every request belongs to until members sign in. */
  readonly familyId: string;
}

/** Builds each request's context before any handler runs. */
export function registerRequestContext(app: FastifyInstance, options: RequestContextOptions): void {
  app.decorateRequest("requestContext", null);
  app.addHook("onRequest", async (request) => {
    request.requestContext = { familyId: options.familyId, log: request.log };
  });
}

/** The request's context; fails closed when the app was built without it. */
export function requestContextOf(request: FastifyRequest): RequestContext {
  if (request.requestContext === null) throw new Error("The request has no request context");
  return request.requestContext;
}
