import type { z } from "zod";
import type { OpenApiDocument } from "./openapi.ts";

type JsonSchema = z.core.JSONSchema._JSONSchema;

/**
 * Every place of the document that needs a description and has none, as a JSON pointer (RFC 6901):
 * each operation, parameter, request body, response and response header, and every property of
 * their schemas at any depth, in objects, arrays' items and unions' members. The OpenAPI file is
 * the API's documentation (docs/architecture/decisions/0016-api-documented-for-others.md).
 */
export function undescribedPlaces(document: OpenApiDocument): string[] {
  const places: string[] = [];
  for (const [path, operations] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(operations)) {
      const at = pointer(["paths", path, method]);
      if (!isDescribed(operation.description)) places.push(at);
      operation.parameters?.forEach((parameter, index) => {
        const parameterAt = `${at}/parameters/${String(index)}`;
        if (!isDescribed(parameter.description)) places.push(parameterAt);
        places.push(...undescribedProperties(parameter.schema, `${parameterAt}/schema`));
      });
      if (operation.requestBody !== undefined) {
        const bodyAt = `${at}/requestBody`;
        if (!isDescribed(operation.requestBody.description)) places.push(bodyAt);
        places.push(...undescribedContent(operation.requestBody.content, `${bodyAt}/content`));
      }
      for (const [status, response] of Object.entries(operation.responses)) {
        const responseAt = `${at}/responses/${escaped(status)}`;
        if (!isDescribed(response.description)) places.push(responseAt);
        for (const [name, header] of Object.entries(response.headers ?? {})) {
          const headerAt = `${responseAt}/headers/${escaped(name)}`;
          if (!isDescribed(header.description)) places.push(headerAt);
          places.push(...undescribedProperties(header.schema, `${headerAt}/schema`));
        }
        if (response.content !== undefined) {
          places.push(...undescribedContent(response.content, `${responseAt}/content`));
        }
      }
    }
  }
  return places;
}

function undescribedContent(
  content: Readonly<Record<string, { readonly schema: JsonSchema }>>,
  at: string,
): string[] {
  return Object.entries(content).flatMap(([mediaType, { schema }]) =>
    undescribedProperties(schema, `${at}/${escaped(mediaType)}/schema`),
  );
}

/**
 * The properties inside a schema that have no description: the schema itself is described where
 * it is used, by its operation, parameter, body, response or property.
 */
function undescribedProperties(schema: JsonSchema, at: string): string[] {
  if (typeof schema === "boolean") return [];
  const places: string[] = [];
  for (const [name, property] of Object.entries(schema.properties ?? {})) {
    const propertyAt = `${at}/properties/${escaped(name)}`;
    if (typeof property === "object" && !isDescribed(property.description)) {
      places.push(propertyAt);
    }
    places.push(...undescribedProperties(property, propertyAt));
  }
  if (schema.items !== undefined && !Array.isArray(schema.items)) {
    places.push(...undescribedProperties(schema.items, `${at}/items`));
  }
  for (const keyword of ["prefixItems", "anyOf", "oneOf", "allOf"] as const) {
    schema[keyword]?.forEach((member, index) => {
      places.push(...undescribedProperties(member, `${at}/${keyword}/${String(index)}`));
    });
  }
  if (typeof schema.additionalProperties === "object") {
    places.push(
      ...undescribedProperties(schema.additionalProperties, `${at}/additionalProperties`),
    );
  }
  return places;
}

function isDescribed(description: string | undefined): boolean {
  return description !== undefined && description.trim() !== "";
}

function pointer(tokens: readonly string[]): string {
  return tokens.map((token) => `/${escaped(token)}`).join("");
}

/** A reference token of a JSON pointer: `~` and `/` escaped (RFC 6901, section 3). */
function escaped(token: string): string {
  return token.replaceAll("~", "~0").replaceAll("/", "~1");
}
