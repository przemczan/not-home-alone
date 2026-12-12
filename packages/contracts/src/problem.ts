import { z } from "zod";

/** Stable problem types (RFC 9457 `type`), which clients map to their own wording. */
export const problemTypes = {
  badRequest: "/problems/bad-request",
  validationFailed: "/problems/validation-failed",
  notFound: "/problems/not-found",
  methodNotAllowed: "/problems/method-not-allowed",
  payloadTooLarge: "/problems/payload-too-large",
  unsupportedMediaType: "/problems/unsupported-media-type",
  internalError: "/problems/internal-error",
  serviceUnavailable: "/problems/service-unavailable",
} as const;

export type ProblemType = (typeof problemTypes)[keyof typeof problemTypes];

export const problemMediaType = "application/problem+json";

/** An `application/problem+json` body. It never holds a stack trace or a file-system path. */
export const problemSchema = z
  .strictObject({
    type: z.string().describe("The problem's stable type, one of the `/problems/…` paths."),
    title: z.string().describe("A short summary of the problem type, in English."),
    status: z.number().int().min(400).max(599).describe("The HTTP status code."),
    detail: z.string().optional().describe("What went wrong this time, in English."),
    reasons: z
      .array(z.string())
      .optional()
      .describe("Every reason the request was refused, so a client can show them all at once."),
  })
  .describe("An error, as RFC 9457 problem details.");

export type Problem = z.infer<typeof problemSchema>;
