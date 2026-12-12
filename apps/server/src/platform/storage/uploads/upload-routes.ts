import { problemTypes, TUS_VERSION, UPLOADS_PATH, uploadsRoutes } from "@nothomealone/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Caller } from "../../http/caller.ts";
import { HttpProblem } from "../../http/problems.ts";
import type { RequestContext } from "../../http/request-context.ts";
import { handle, type RouteHandlers } from "../../http/routes.ts";
import type { Logger } from "../../logger.ts";
import type { TusUploads, UploadStatus } from "./tus-uploads.ts";

/** How often expired uploads are swept. */
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

/** The handlers of the upload routes, registered with the route table's. */
export function createUploadHandlers(uploads: TusUploads): RouteHandlers {
  return {
    ...handle(uploadsRoutes.createUpload, async ({ headers }, context) => {
      const created = await uploads.create(
        signedInCaller(context).memberId,
        headers["upload-length"],
        headers["upload-metadata"],
      );
      return {
        status: 201,
        headers: { location: created.location, "upload-expires": httpDate(created.expiresAt) },
      };
    }),
    ...handle(uploadsRoutes.getUploadOffset, async ({ params }, context) => {
      const status = await uploads.status(signedInCaller(context).memberId, params.uploadId);
      return {
        status: 200,
        headers: {
          "upload-offset": status.offset,
          "upload-length": status.length,
          "upload-expires": httpDate(status.expiresAt),
          "cache-control": "no-store",
          ...fileIdHeader(status),
        },
      };
    }),
    ...handle(uploadsRoutes.appendToUpload, async ({ params, headers, body }, context) => {
      const status = await uploads.append(signedInCaller(context).memberId, params.uploadId, {
        offset: headers["upload-offset"],
        contentLength: headers["content-length"],
        body,
      });
      return {
        status: 204,
        headers: {
          "upload-offset": status.offset,
          "upload-expires": httpDate(status.expiresAt),
          ...fileIdHeader(status),
        },
      };
    }),
    ...handle(uploadsRoutes.cancelUpload, async ({ params }, context) => {
      await uploads.cancel(signedInCaller(context).memberId, params.uploadId);
      return { status: 204 };
    }),
  };
}

/**
 * The tus protocol around the upload routes: every request under `/api/v1/uploads` must speak tus
 * 1.0.0 and every answer says it does, and expired uploads are swept every hour until the app
 * closes.
 */
export function registerUploadProtocol(
  app: FastifyInstance,
  uploads: TusUploads,
  logger: Logger,
): void {
  app.addHook("onRequest", async (request) => {
    if (!isUploadRequest(request)) return;
    if (request.headers["tus-resumable"] === TUS_VERSION) return;
    throw new HttpProblem(412, problemTypes.tusVersionUnsupported, {
      detail: `Only tus ${TUS_VERSION} is served.`,
      headers: { "tus-version": TUS_VERSION },
    });
  });
  app.addHook("onSend", async (request, reply) => {
    if (isUploadRequest(request)) void reply.header("tus-resumable", TUS_VERSION);
  });

  const sweep = setInterval(() => {
    uploads.sweepExpired().catch((error: unknown) => {
      logger.error({ err: error }, "Expired uploads could not be swept");
    });
  }, SWEEP_INTERVAL_MS);
  sweep.unref();
  app.addHook("onClose", async () => {
    clearInterval(sweep);
  });
}

function isUploadRequest(request: FastifyRequest): boolean {
  const path = request.routeOptions.url;
  return path !== undefined && (path === UPLOADS_PATH || path.startsWith(`${UPLOADS_PATH}/`));
}

function signedInCaller(context: RequestContext): Caller {
  if (context.caller === null) throw new Error("A signed-in route ran without a caller");
  return context.caller;
}

function fileIdHeader(status: UploadStatus): { readonly "upload-file-id"?: string } {
  return status.fileId === undefined ? {} : { "upload-file-id": status.fileId };
}

/** An HTTP date (RFC 9110, 5.6.7), as `Upload-Expires` takes it. */
function httpDate(date: Date): string {
  return date.toUTCString();
}
