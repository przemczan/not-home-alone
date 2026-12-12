import {
  defineRoute,
  problemMediaType,
  problemTypes,
  type RouteDefinition,
} from "@nothomealone/contracts";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { apiHeaders, buildTestApp, type TestApp } from "../../test-support/test-app.ts";
import { HttpProblem } from "./problems.ts";
import { handle, registerRoutes, RouteRegistrationError, type RouteHandlers } from "./routes.ts";

const itemSchema = z.strictObject({ id: z.string(), name: z.string(), familyId: z.string() });

const testRoutes = {
  addItem: defineRoute({
    method: "post",
    path: "/api/v1/lists/:listId/items",
    operationId: "addItem",
    description: "Adds an item, for tests.",
    access: "public",
    request: {
      params: z.object({ listId: z.string() }),
      body: z.strictObject({ name: z.string().min(1), quantity: z.number().int().positive() }),
    },
    responses: { 201: itemSchema },
  }),
  fail: defineRoute({
    method: "get",
    path: "/api/v1/fail",
    operationId: "fail",
    description: "Throws, for tests.",
    access: "public",
    responses: { 200: z.object({}) },
  }),
  refuse: defineRoute({
    method: "get",
    path: "/api/v1/refuse",
    operationId: "refuse",
    description: "Answers a problem, for tests.",
    access: "public",
    responses: { 200: z.object({}) },
  }),
  answerBadly: defineRoute({
    method: "get",
    path: "/api/v1/answer-badly",
    operationId: "answerBadly",
    description: "Answers a body its contract doesn't allow, for tests.",
    access: "public",
    responses: { 200: z.strictObject({ ok: z.boolean() }) },
  }),
} as const;

const testHandlers: RouteHandlers = {
  ...handle(testRoutes.addItem, ({ params, body }, context) => ({
    status: 201,
    body: { id: `${params.listId}-1`, name: body.name, familyId: context.familyId },
  })),
  ...handle(testRoutes.fail, () => {
    throw new Error("secret /var/lib/nothomealone/db details");
  }),
  ...handle(testRoutes.refuse, () => {
    throw new HttpProblem(400, problemTypes.badRequest, { reasons: ["one", "two"] });
  }),
  // Not made with handle(), so it can answer a body the route's contract refuses.
  answerBadly: async () => ({ status: 200, body: { ok: "yes" } }),
};

describe("routes of the table", () => {
  let server: TestApp;
  beforeEach(async () => {
    server = await buildTestApp({
      extraRoutes: { table: Object.values(testRoutes), handlers: testHandlers },
    });
  });
  afterEach(async () => {
    await server.close();
  });

  it("hands the handler its parsed input and the request context", async () => {
    const response = await server.app.inject({
      method: "POST",
      headers: apiHeaders,
      url: "/api/v1/lists/groceries/items",
      payload: { name: "milk", quantity: 2 },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      id: "groceries-1",
      name: "milk",
      familyId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  it("refuses a bad body with every reason", async () => {
    const response = await server.app.inject({
      method: "POST",
      headers: apiHeaders,
      url: "/api/v1/lists/groceries/items",
      payload: { quantity: -1 },
    });
    expect(response.statusCode).toBe(400);
    expect(response.headers["content-type"]).toContain(problemMediaType);
    const body = response.json<{ type: string; reasons: string[] }>();
    expect(body.type).toBe(problemTypes.validationFailed);
    expect(body.reasons).toHaveLength(2);
    expect(body.reasons[0]).toMatch(/^body\.name: /);
    expect(body.reasons[1]).toMatch(/^body\.quantity: /);
  });

  it("refuses malformed JSON as a bad request", async () => {
    const response = await server.app.inject({
      method: "POST",
      url: "/api/v1/lists/groceries/items",
      headers: { ...apiHeaders, "content-type": "application/json" },
      payload: "{not json",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ type: problemTypes.badRequest });
  });

  it("refuses a body of another media type with 415", async () => {
    const response = await server.app.inject({
      method: "POST",
      url: "/api/v1/lists/groceries/items",
      headers: { ...apiHeaders, "content-type": "text/plain" },
      payload: "milk",
    });
    expect(response.statusCode).toBe(415);
    expect(response.json()).toMatchObject({ type: problemTypes.unsupportedMediaType });
  });

  it("refuses a body over 1 MiB with 413", async () => {
    const response = await server.app.inject({
      method: "POST",
      headers: apiHeaders,
      url: "/api/v1/lists/groceries/items",
      payload: { name: "x".repeat(1024 * 1024), quantity: 1 },
    });
    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ type: problemTypes.payloadTooLarge });
  });

  it("answers a thrown error with a bare 500 problem", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/fail" });
    expect(response.statusCode).toBe(500);
    expect(response.headers["content-type"]).toContain(problemMediaType);
    expect(response.json()).toEqual({
      type: problemTypes.internalError,
      title: "Internal server error",
      status: 500,
    });
  });

  it("answers a thrown HttpProblem as itself", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/refuse" });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      type: problemTypes.badRequest,
      title: "Bad request",
      status: 400,
      reasons: ["one", "two"],
    });
  });

  it("answers a body the contract doesn't allow with a 500 problem", async () => {
    const response = await server.app.inject({ method: "GET", url: "/api/v1/answer-badly" });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({ type: problemTypes.internalError });
  });
});

function register(table: readonly RouteDefinition[], given: RouteHandlers): void {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerRoutes(app, table, given);
}

describe("registerRoutes", () => {
  const route = testRoutes.fail;
  const handlers = handle(route, () => ({ status: 200, body: {} }));

  it("registers a route with its handler", () => {
    expect(() => {
      register([route], handlers);
    }).not.toThrow();
  });

  it("fails on a route with no handler", () => {
    expect(() => {
      register([route], {});
    }).toThrow(new RouteRegistrationError("Route fail has no handler"));
  });

  it("fails on a handler with no route", () => {
    expect(() => {
      register([], handlers);
    }).toThrow(new RouteRegistrationError("Handlers for no route of the table: fail"));
  });

  it("fails on a path outside /api/v1/", () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a route the types refuse.
    const outside = { ...route, path: "/api/v2/fail" } as unknown as RouteDefinition;
    expect(() => {
      register([outside], handlers);
    }).toThrow(/must have a path under \/api\/v1\//);
  });

  it("fails on an unknown access level", () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a route the types refuse.
    const unknownAccess = { ...route, access: "members" } as unknown as RouteDefinition;
    expect(() => {
      register([unknownAccess], handlers);
    }).toThrow(/unknown access level/);
  });

  it("fails on a module route when no module guard is given", () => {
    const moduleRoute = { ...route, module: "notes", access: "view" } as const;
    expect(() => {
      register([moduleRoute], handlers);
    }).toThrow(/of module notes has no module guard/);
  });
});
