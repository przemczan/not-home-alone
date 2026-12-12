import { describe, expect, it } from "vitest";
import { z } from "zod";
import { undescribedPlaces } from "./openapi-descriptions.ts";
import { openApiDocument } from "./openapi.ts";
import { noContent } from "./route.ts";
import { routeTable } from "./route-table.ts";

describe("the route table's OpenAPI file", () => {
  it("describes every route and field", () => {
    expect(
      undescribedPlaces(openApiDocument(routeTable)),
      "Each of these places of the OpenAPI file needs a description: add `.describe(...)` to its zod schema, or a `description` to its route.",
    ).toEqual([]);
  });
});

describe("undescribedPlaces", () => {
  it("passes a route described everywhere", () => {
    const document = openApiDocument([
      {
        method: "post",
        path: "/api/v1/lists/:listId/items",
        operationId: "addItem",
        description: "Adds an item.",
        access: "member",
        request: {
          params: z.object({ listId: z.string().describe("The list's id.") }),
          body: z
            .object({ name: z.string().describe("The item's name.") })
            .describe("The new item."),
        },
        responses: {
          201: z.object({ id: z.string().describe("The item's id.") }).describe("The added item."),
          204: noContent("Nothing to add."),
        },
        responseHeaders: { 201: z.object({ location: z.string().describe("Where it is.") }) },
      },
    ]);

    expect(undescribedPlaces(document)).toEqual([]);
  });

  it("names each place without a description, nested fields included, by JSON pointer", () => {
    const document = openApiDocument([
      {
        method: "post",
        path: "/api/v1/lists/:listId/items",
        operationId: "addItem",
        description: " ",
        access: "member",
        request: {
          params: z.object({ listId: z.string() }),
          body: z.object({
            name: z.string().describe("The item's name."),
            tags: z.array(z.object({ label: z.string() })).describe("The item's tags."),
            details: z
              .object({ note: z.string().optional() })
              .describe("More about the item.")
              .optional(),
            source: z
              .union([z.object({ url: z.string() }), z.string()])
              .describe("Where it came from."),
          }),
        },
        responses: { 201: z.object({ id: z.string() }) },
        responseHeaders: { 201: z.object({ location: z.string() }) },
      },
    ]);

    const operation = "/paths/~1api~1v1~1lists~1{listId}~1items/post";
    const body = `${operation}/requestBody/content/application~1json/schema`;
    expect(undescribedPlaces(document)).toEqual([
      operation,
      `${operation}/parameters/0`,
      `${operation}/requestBody`,
      `${body}/properties/tags/items/properties/label`,
      `${body}/properties/details/properties/note`,
      `${body}/properties/source/anyOf/0/properties/url`,
      `${operation}/responses/201`,
      `${operation}/responses/201/headers/location`,
      `${operation}/responses/201/content/application~1json/schema/properties/id`,
    ]);
  });
});
