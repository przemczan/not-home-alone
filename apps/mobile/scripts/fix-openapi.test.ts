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

  it("returns a copy and leaves the input unchanged", () => {
    const document = { enum: [1, 2], type: "number" };
    const fixed = fixOpenApi(document);
    expect(fixed).not.toBe(document);
    expect(document).toEqual({ enum: [1, 2], type: "number" });
  });
});
