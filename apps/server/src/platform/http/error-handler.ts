import { problemTypes, type Problem, type ProblemType } from "@nothomealone/contracts";
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { HttpProblem, problem, sendProblem } from "./problems.ts";

/** The problem type of each client error status Fastify raises itself. */
const problemTypeByStatus: Partial<Record<number, ProblemType>> = {
  400: problemTypes.badRequest,
  404: problemTypes.notFound,
  405: problemTypes.methodNotAllowed,
  413: problemTypes.payloadTooLarge,
  415: problemTypes.unsupportedMediaType,
};

interface ValidationIssue {
  readonly instancePath?: unknown;
  readonly message?: unknown;
}

/** Maps any error to the problem answered for it; anything unexpected is a bare 500. */
export function problemFor(error: unknown): Problem {
  if (error instanceof HttpProblem) return error.toProblem();
  if (isObject(error) && Array.isArray(error["validation"])) {
    const context =
      typeof error["validationContext"] === "string" ? error["validationContext"] : "request";
    const issues = error["validation"] as readonly ValidationIssue[];
    return problem(400, problemTypes.validationFailed, {
      reasons: issues.map((issue) => validationReason(context, issue)),
    });
  }
  const status = isObject(error) ? error["statusCode"] : undefined;
  if (typeof status === "number" && Number.isInteger(status) && status >= 400 && status < 500) {
    return problem(status, problemTypeByStatus[status] ?? problemTypes.badRequest);
  }
  // No message, stack or path: they could tell a caller about the server's insides.
  return problem(500, problemTypes.internalError);
}

/** `body.items.0.name: Invalid input` from the issue at `/items/0/name` of the body. */
function validationReason(context: string, issue: ValidationIssue): string {
  const path =
    typeof issue.instancePath === "string"
      ? issue.instancePath.split("/").filter((part) => part !== "")
      : [];
  const message = typeof issue.message === "string" ? issue.message : "Invalid value";
  return `${[context, ...path].join(".")}: ${message}`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  const body = problemFor(error);
  if (body.status >= 500) request.log.error({ err: error }, "The request failed");
  else request.log.info({ status: body.status, type: body.type }, "The request was refused");
  if (error instanceof HttpProblem) void reply.headers(error.headers);
  return sendProblem(reply, body);
}

/** Every error answer of the app is `application/problem+json` (0006-api-shape-and-versioning.md). */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler(handleError);
}

/** For errors Fastify raises before routing, such as a malformed URL. */
export function frameworkErrorHandler(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  void handleError(error, request, reply);
}
