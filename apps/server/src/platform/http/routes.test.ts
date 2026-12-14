import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import {
  binary,
  defineRoute,
  noContent,
  problemMediaType,
  problemTypes,
  type RouteDefinition,
} from "@nothomealone/contracts";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { BODY_LIMIT_BYTES } from "../../app.ts";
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
    }).toThrow(/must have a path under \/api\/v1\/ or be one of \/api\/meta/);
  });

  it("registers a platform route at an unversioned path", () => {
    const meta = { ...route, operationId: "meta", path: "/api/meta" } as const;
    expect(() => {
      register(
        [meta],
        handle(meta, () => ({ status: 200, body: {} })),
      );
    }).not.toThrow();
  });

  it("fails on a module route at an unversioned path", () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a route the types refuse.
    const moduleRoute = {
      ...route,
      module: "lists",
      access: "view",
      path: "/api/meta",
    } as unknown as RouteDefinition;
    expect(() => {
      register([moduleRoute], handlers);
    }).toThrow(/of module lists must have a path under \/api\/v1\//);
  });

  it("fails on an unknown access level", () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a route the types refuse.
    const unknownAccess = { ...route, access: "members" } as unknown as RouteDefinition;
    expect(() => {
      register([unknownAccess], handlers);
    }).toThrow(/unknown access level/);
  });

  it.each(["post", "put", "patch", "delete"] as const)(
    "fails on a secret-link module route on %s, as only a GET may have it",
    (method) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a route the types refuse.
      const secretLink = {
        ...route,
        method,
        module: "notes",
        access: "secret-link",
      } as unknown as RouteDefinition;
      expect(() => {
        register([secretLink], handlers);
      }).toThrow(/of module notes has secret-link access, which only a GET may have/);
    },
  );

  it("fails on a module route when no module guard is given", () => {
    const moduleRoute = { ...route, module: "notes", access: "view" } as const;
    expect(() => {
      register([moduleRoute], handlers);
    }).toThrow(/of module notes has no module guard/);
  });
});

describe("routes beyond JSON", () => {
  const streamRoutes = {
    countBytes: defineRoute({
      method: "put",
      path: "/api/v1/blobs/:blobId",
      operationId: "countBytes",
      description: "Reads a stream body and answers its size in a header, for tests.",
      access: "public",
      request: {
        params: z.object({ blobId: z.string() }),
        headers: z.object({ "x-chunk": z.string().regex(/^\d+$/).transform(Number) }),
        stream: { mediaType: "application/x-test-bytes", description: "Any bytes." },
      },
      responses: { 204: noContent("Counted.") },
      responseHeaders: { 204: z.object({ "x-bytes": z.number(), "x-chunk": z.number() }) },
    }),
    peekBlob: defineRoute({
      method: "head",
      path: "/api/v1/blobs/:blobId",
      operationId: "peekBlob",
      description: "Answers a header and no body, for tests.",
      access: "public",
      request: { params: z.object({ blobId: z.string() }) },
      responses: { 200: noContent("The blob's size, in a header.") },
      responseHeaders: { 200: z.object({ "x-size": z.number() }) },
    }),
    readBlob: defineRoute({
      method: "get",
      path: "/api/v1/blobs/:blobId/bytes",
      operationId: "readBlob",
      description: "Streams bytes on the reply itself, for tests.",
      access: "public",
      request: { params: z.object({ blobId: z.string().length(2) }) },
      responses: { 200: binary({ mediaType: "*/*", description: "The bytes." }) },
    }),
  } as const;
  const BLOB_BYTES = Buffer.from("raw bytes, not JSON:");
  let received: unknown;
  const streamHandlers: RouteHandlers = {
    ...handle(streamRoutes.countBytes, async ({ headers, body }) => {
      received = body;
      const bytes = (await buffer(body)).length;
      return { status: 204, headers: { "x-bytes": bytes, "x-chunk": headers["x-chunk"] } };
    }),
    ...handle(streamRoutes.peekBlob, () => ({ status: 200, headers: { "x-size": 42 } })),
    ...handle(streamRoutes.readBlob, async ({ params }, _context, { request, reply }) => {
      void reply.code(200).header("content-type", "application/x-test-bytes");
      void reply.header("content-length", String(BLOB_BYTES.length));
      if (request.method === "HEAD") return reply.send();
      return reply.send(Readable.from([BLOB_BYTES, Buffer.from(params.blobId)]));
    }),
  };

  let server: TestApp;
  beforeEach(async () => {
    received = undefined;
    server = await buildTestApp({
      extraRoutes: { table: Object.values(streamRoutes), handlers: streamHandlers },
    });
  });
  afterEach(async () => {
    await server.close();
  });

  it("hands a stream route its body unread, past the JSON body limit, with its parsed headers", async () => {
    const payload = Buffer.alloc(BODY_LIMIT_BYTES * 2 + 1, 7);
    const response = await server.app.inject({
      method: "PUT",
      url: "/api/v1/blobs/b1",
      headers: { ...apiHeaders, "content-type": "application/x-test-bytes", "x-chunk": "3" },
      payload,
    });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    expect(received).toBeInstanceOf(Readable);
    expect(response.headers["x-bytes"]).toBe(String(payload.length));
    expect(response.headers["x-chunk"]).toBe("3");
  });

  it("refuses a stream route's body of another media type, and its media type on other routes", async () => {
    const json = await server.app.inject({
      method: "PUT",
      url: "/api/v1/blobs/b1",
      headers: { ...apiHeaders, "x-chunk": "1" },
      payload: { not: "bytes" },
    });
    expect(json.statusCode).toBe(415);
    expect(json.json()).toMatchObject({ type: problemTypes.unsupportedMediaType });

    const elsewhere = await server.app.inject({
      method: "POST",
      url: "/api/v1/session",
      headers: { ...apiHeaders, "content-type": "application/x-test-bytes" },
      payload: "bytes",
    });
    expect(elsewhere.statusCode).toBe(415);
  });

  it("refuses a request whose declared headers aren't valid", async () => {
    const response = await server.app.inject({
      method: "PUT",
      url: "/api/v1/blobs/b1",
      headers: { ...apiHeaders, "content-type": "application/x-test-bytes", "x-chunk": "many" },
      payload: "bytes",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ type: problemTypes.validationFailed });
  });

  it("answers a HEAD route's headers with no body", async () => {
    const response = await server.app.inject({ method: "HEAD", url: "/api/v1/blobs/b1" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["x-size"]).toBe("42");
    expect(response.body).toBe("");
  });

  it("lets a binary route stream its bytes on the reply, and answer HEAD itself", async () => {
    const get = await server.app.inject({ method: "GET", url: "/api/v1/blobs/b1/bytes" });
    expect(get.statusCode).toBe(200);
    expect(get.headers["content-type"]).toBe("application/x-test-bytes");
    expect(get.body).toBe("raw bytes, not JSON:b1");

    const head = await server.app.inject({ method: "HEAD", url: "/api/v1/blobs/b1/bytes" });
    expect(head.statusCode).toBe(200);
    expect(head.headers["content-length"]).toBe(String(BLOB_BYTES.length));
    expect(head.body).toBe("");
  });

  it("validates a binary route's request like any other", async () => {
    const invalid = await server.app.inject({ method: "GET", url: "/api/v1/blobs/too-long/bytes" });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ type: problemTypes.validationFailed });
  });
});
