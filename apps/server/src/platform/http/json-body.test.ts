import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerJsonBodyParser } from "./json-body.ts";

/** Answers the body the request parsed to, or "none" when it had none. */
function echo(request: FastifyRequest, reply: FastifyReply): void {
  void reply.send({ body: request.body ?? "none" });
}

describe("the JSON body parser", () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    app = Fastify();
    registerJsonBodyParser(app);
    app.put("/echo", echo);
    app.delete("/echo", echo);
    await app.ready();
  });
  afterEach(async () => {
    await app.close();
  });

  it.each(["PUT", "DELETE"] as const)(
    "reads a %s labelled JSON with no bytes as one with no body",
    async (method) => {
      const response = await app.inject({
        method,
        url: "/echo",
        headers: { "content-type": "application/json" },
      });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toEqual({ body: "none" });
    },
  );

  it("parses a JSON body as Fastify does", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/echo",
      headers: { "content-type": "application/json; charset=utf-8" },
      payload: '{"name":"milk"}',
    });
    expect(response.json()).toEqual({ body: { name: "milk" } });
  });

  it("still refuses malformed JSON and a poisoned prototype", async () => {
    for (const payload of ["{", '{"__proto__":{"admin":true}}']) {
      const response = await app.inject({
        method: "PUT",
        url: "/echo",
        headers: { "content-type": "application/json" },
        payload,
      });
      expect(response.statusCode, payload).toBe(400);
    }
  });
});
