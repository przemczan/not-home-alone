import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { OPENAPI_FILE } from "./openapi-file.ts";
import { openApiDocument } from "./openapi.ts";
import { routeTable } from "./route-table.ts";

describe("the committed openapi.json", () => {
  it("matches the route table", async () => {
    const committed: unknown = JSON.parse(await readFile(OPENAPI_FILE, "utf8"));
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
    });
  });
});
