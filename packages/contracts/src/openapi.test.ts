import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { openApiFiles } from "./openapi-files.ts";
import { openApiDocument } from "./openapi.ts";
import { binary, noContent } from "./route.ts";
import { routeTable } from "./route-table.ts";

describe("the committed openapi.json", () => {
  it("matches the route table", async () => {
    const committed: unknown = JSON.parse(await readFile(openApiFiles.v1, "utf8"));
    expect(
      committed,
      "packages/contracts/openapi.json is out of date with the route table; run `pnpm openapi` and commit the file.",
    ).toEqual(openApiDocument(routeTable));
  });
});

describe("openApiDocument", () => {
  it("describes a route's parameters, body and responses", () => {
    const document = openApiDocument([
      {
        method: "patch",
        path: "/api/v1/members/:memberId",
        operationId: "renameMember",
        description: "Renames a member.",
        access: "public",
        request: {
          params: z.object({ memberId: z.string() }),
          query: z.object({ dryRun: z.boolean().optional() }),
          body: z.object({ name: z.string() }),
        },
        responses: {
          200: z.object({ id: z.string(), name: z.string() }).describe("The renamed member."),
        },
      },
    ]);

    expect(document).toEqual({
      openapi: "3.1.0",
      info: { title: "NotHomeAlone API", version: "v1" },
      paths: {
        "/api/v1/members/{memberId}": {
          patch: {
            operationId: "renameMember",
            description: "Renames a member.",
            "x-access": "public",
            parameters: [
              { name: "memberId", in: "path", required: true, schema: { type: "string" } },
              { name: "dryRun", in: "query", required: false, schema: { type: "boolean" } },
            ],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { name: { type: "string" } },
                    required: ["name"],
                  },
                },
              },
            },
            responses: {
              200: {
                description: "The renamed member.",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      description: "The renamed member.",
                      properties: { id: { type: "string" }, name: { type: "string" } },
                      required: ["id", "name"],
                      additionalProperties: false,
                    },
                  },
                },
              },
              default: {
                description: "An error, as RFC 9457 problem details.",
                content: {
                  "application/problem+json": {
                    schema: expect.objectContaining({
                      type: "object",
                      required: ["type", "title", "status"],
                      additionalProperties: false,
                    }),
                  },
                },
              },
            },
          },
        },
      },
      components: {
        securitySchemes: {
          sessionCookie: expect.objectContaining({
            type: "apiKey",
            in: "cookie",
            name: "__Host-nha_session",
          }),
          bearer: expect.objectContaining({ type: "http", scheme: "bearer" }),
        },
      },
    });
  });

  it("marks a body the route lets be left out as not required", () => {
    const document = openApiDocument([
      {
        method: "delete",
        path: "/api/v1/things",
        operationId: "clearThings",
        description: "Clears things.",
        access: "public",
        request: { body: z.object({ ids: z.array(z.string()) }).optional() },
        responses: { 204: noContent("Cleared.") },
      },
    ]);

    expect(document.paths["/api/v1/things"]?.["delete"]?.requestBody?.required).toBe(false);
  });

  it("takes a signed-in route's session by its cookie or a bearer token, and a public route's by neither", () => {
    const route = {
      method: "post",
      path: "/api/v1/things",
      description: "Does a thing.",
      request: {},
      responses: { 204: noContent("Done.") },
    } as const;
    const document = openApiDocument([
      { ...route, operationId: "memberThing", access: "member" },
      { ...route, path: "/api/v1/public-things", operationId: "publicThing", access: "public" },
    ]);

    expect(document.paths["/api/v1/things"]?.["post"]?.security).toEqual([
      { sessionCookie: [] },
      { bearer: [] },
    ]);
    expect(document.paths["/api/v1/public-things"]?.["post"]).not.toHaveProperty("security");
  });

  it("describes header parameters, a stream body, an answer with no body and response headers", () => {
    const document = openApiDocument([
      {
        method: "patch",
        path: "/api/v1/uploads/:uploadId",
        operationId: "appendToUpload",
        description: "Appends bytes.",
        access: "member",
        request: {
          params: z.object({ uploadId: z.string() }),
          headers: z.object({
            "upload-offset": z.string(),
            "content-length": z.string().optional(),
          }),
          stream: { mediaType: "application/offset+octet-stream", description: "The bytes." },
        },
        responses: { 204: noContent("Stored.") },
        responseHeaders: {
          204: z.object({
            "upload-offset": z.number().int(),
            "upload-file-id": z.string().optional(),
          }),
        },
      },
    ]);

    const operation = document.paths["/api/v1/uploads/{uploadId}"]?.["patch"];
    expect(operation?.parameters).toEqual([
      { name: "uploadId", in: "path", required: true, schema: { type: "string" } },
      { name: "upload-offset", in: "header", required: true, schema: { type: "string" } },
      { name: "content-length", in: "header", required: false, schema: { type: "string" } },
    ]);
    expect(operation?.requestBody).toEqual({
      required: true,
      description: "The bytes.",
      content: {
        "application/offset+octet-stream": { schema: { type: "string", format: "binary" } },
      },
    });
    expect(operation?.responses["204"]).toEqual({
      description: "Stored.",
      headers: {
        "upload-offset": {
          required: true,
          schema: {
            type: "integer",
            minimum: Number.MIN_SAFE_INTEGER,
            maximum: Number.MAX_SAFE_INTEGER,
          },
        },
        "upload-file-id": { required: false, schema: { type: "string" } },
      },
    });
  });

  it("describes a binary answer as bytes of its media type", () => {
    const document = openApiDocument([
      {
        method: "get",
        path: "/api/v1/files/:fileId",
        operationId: "downloadFile",
        description: "Streams a file.",
        access: "member",
        responses: {
          200: binary({ mediaType: "*/*", description: "The whole file." }),
          304: noContent("Unchanged."),
        },
        responseHeaders: { 200: z.object({ etag: z.string() }) },
      },
    ]);

    const responses = document.paths["/api/v1/files/{fileId}"]?.["get"]?.responses;
    expect(responses?.["200"]).toEqual({
      description: "The whole file.",
      content: { "*/*": { schema: { type: "string", format: "binary" } } },
      headers: { etag: { required: true, schema: { type: "string" } } },
    });
    expect(responses?.["304"]).toEqual({ description: "Unchanged." });
  });

  it("lists a problem with headers of its own under its status, beside the default problem", () => {
    const document = openApiDocument([
      {
        method: "post",
        path: "/api/v1/uploads",
        operationId: "createUpload",
        description: "Starts an upload.",
        access: "member",
        responses: { 201: noContent("Created.") },
        problemHeaders: { 413: z.object({ "tus-max-size": z.string() }) },
      },
    ]);

    const responses = document.paths["/api/v1/uploads"]?.["post"]?.responses;
    expect(responses?.["413"]).toEqual({
      ...responses?.["default"],
      headers: { "tus-max-size": { required: true, schema: { type: "string" } } },
    });
    expect(responses?.["default"]?.headers).toBeUndefined();
  });
});
