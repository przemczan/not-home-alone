import { describe, expect, it } from "vitest";
import { fixOpenApi } from "./fix-openapi.ts";

describe("fixOpenApi", () => {
  it("drops an empty additionalProperties from a schema with properties, anywhere", () => {
    const fixed = fixOpenApi({
      a: {
        b: [{ type: "object", properties: { x: { type: "string" } }, additionalProperties: {} }],
      },
    });
    expect(fixed).toEqual({
      a: { b: [{ type: "object", properties: { x: { type: "string" } } }] },
    });
  });

  it("keeps additionalProperties that is false, not empty or without properties", () => {
    const document = {
      one: { properties: {}, additionalProperties: false },
      two: { properties: {}, additionalProperties: { type: "string" } },
      three: { type: "object", additionalProperties: {} },
    };
    expect(fixOpenApi(document)).toEqual(document);
  });

  it("turns an integer number enum into an integer and drops its default", () => {
    expect(
      fixOpenApi({ type: "number", enum: [1, 7, 30], default: 7, description: "Days." }),
    ).toEqual({ type: "integer", description: "Days." });
  });

  it("turns a union of integer consts into an integer, keeping its description", () => {
    expect(
      fixOpenApi({
        description: "Days.",
        anyOf: [
          { type: "number", const: 0 },
          { type: "number", const: 7 },
        ],
      }),
    ).toEqual({ type: "integer", description: "Days." });
  });

  it("leaves a union of string consts, or of consts with more to them, alone", () => {
    const document = {
      a: {
        anyOf: [
          { type: "string", const: "on" },
          { type: "string", const: "off" },
        ],
      },
      b: {
        anyOf: [
          { type: "number", const: 1, description: "One." },
          { type: "number", const: 2 },
        ],
      },
    };
    expect(fixOpenApi(document)).toEqual(document);
  });

  it("marks an integer whose range goes past 32 bits as int64, anywhere", () => {
    expect(
      fixOpenApi({
        size: { type: "integer", minimum: 0, maximum: 9007199254740991 },
        reserve: { type: "integer", minimum: 536870912, maximum: 1099511627776 },
        offset: { type: "integer", minimum: -9007199254740991, maximum: 0 },
      }),
    ).toEqual({
      size: { type: "integer", minimum: 0, maximum: 9007199254740991, format: "int64" },
      reserve: { type: "integer", minimum: 536870912, maximum: 1099511627776, format: "int64" },
      offset: { type: "integer", minimum: -9007199254740991, maximum: 0, format: "int64" },
    });
  });

  it("leaves an integer within 32 bits, unbounded, or with a format, alone", () => {
    const document = {
      unbounded: { type: "integer" },
      status: { type: "integer", minimum: 400, maximum: 599 },
      edges: { type: "integer", minimum: -2147483648, maximum: 2147483647 },
      formatted: { type: "integer", format: "int32", minimum: 0, maximum: 9007199254740991 },
    };
    expect(fixOpenApi(document)).toEqual(document);
  });

  it("keeps a non-integer number enum but drops its default", () => {
    expect(fixOpenApi({ type: "number", enum: [0.5, 1], default: 1 })).toEqual({
      type: "number",
      enum: [0.5, 1],
    });
  });

  it("leaves string and mixed enums alone", () => {
    const document = {
      a: { type: "string", enum: ["a", "b"], default: "a" },
      b: { enum: [1, "x"], default: 1 },
    };
    expect(fixOpenApi(document)).toEqual(document);
  });

  it("turns a parameter's union of strings into one string, keeping its description", () => {
    expect(
      fixOpenApi({
        name: "folder",
        in: "query",
        schema: {
          description: "A folder or none.",
          anyOf: [
            { type: "string", format: "uuid" },
            { type: "string", enum: ["none"] },
          ],
        },
      }),
    ).toEqual({
      name: "folder",
      in: "query",
      schema: { type: "string", description: "A folder or none." },
    });
  });

  it("leaves a mixed union and a union outside a parameter alone", () => {
    const document = {
      parameter: { in: "query", schema: { oneOf: [{ type: "string" }, { type: "integer" }] } },
      property: { anyOf: [{ type: "string" }, { type: "string" }] },
    };
    expect(fixOpenApi(document)).toEqual(document);
  });

  it("opens the SSO provider kind into a plain string, anywhere, keeping its description", () => {
    expect(
      fixOpenApi({
        kind: {
          type: "string",
          enum: ["google", "github", "facebook", "microsoft", "oidc"],
          description: "The kind of provider.",
        },
      }),
    ).toEqual({ kind: { type: "string", description: "The kind of provider." } });
  });

  it("leaves a one-kind enum, as an add request's branch holds, alone", () => {
    const document = { kind: { type: "string", enum: ["microsoft"], description: "Microsoft." } };
    expect(fixOpenApi(document)).toEqual(document);
  });

  it("opens the location send purposes into plain strings", () => {
    expect(
      fixOpenApi({ items: { type: "string", enum: ["own-reminders", "connections"] } }),
    ).toEqual({ items: { type: "string" } });
  });

  it("drops an object schema's object default, anywhere", () => {
    expect(
      fixOpenApi({
        accounts: {
          type: "object",
          default: { choice: "personal", tenantId: null },
          properties: { choice: { type: "string" } },
        },
      }),
    ).toEqual({ accounts: { type: "object", properties: { choice: { type: "string" } } } });
  });

  it("returns a copy and leaves the input unchanged", () => {
    const document = { enum: [1, 2], type: "number" };
    const fixed = fixOpenApi(document);
    expect(fixed).not.toBe(document);
    expect(document).toEqual({ enum: [1, 2], type: "number" });
  });
});
