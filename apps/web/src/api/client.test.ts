import { problemMediaType, defineRoute, platformRoutes } from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiProblem, ServerUnreachable, callRoute } from "./client.ts";

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(response));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("callRoute", () => {
  it("returns the parsed answer", async () => {
    const fetchMock = stubFetch(Response.json({ defaultLanguage: "en" }));
    await expect(callRoute(platformRoutes.instance)).resolves.toEqual({ defaultLanguage: "en" });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/instance");
    expect(init?.method).toBe("GET");
  });

  it("throws the problem the server sent", async () => {
    const problem = { type: "/problems/not-found", title: "Not found", status: 404 };
    stubFetch(
      new Response(JSON.stringify(problem), {
        status: 404,
        headers: { "content-type": problemMediaType },
      }),
    );
    const error = await callRoute(platformRoutes.instance).catch((caught: unknown) => caught);
    if (!(error instanceof ApiProblem)) throw new Error("Expected an ApiProblem.");
    expect(error.problem).toEqual(problem);
  });

  it("makes a problem of an error that isn't one", async () => {
    stubFetch(new Response("<html>", { status: 502 }));
    const error = await callRoute(platformRoutes.instance).catch((caught: unknown) => caught);
    if (!(error instanceof ApiProblem)) throw new Error("Expected an ApiProblem.");
    expect(error.status).toBe(502);
  });

  it("rejects an answer that doesn't match the schema", async () => {
    stubFetch(Response.json({ defaultLanguage: "de" }));
    await expect(callRoute(platformRoutes.instance)).rejects.toBeInstanceOf(z.ZodError);
  });

  it("reports a network failure as an unreachable server", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    await expect(callRoute(platformRoutes.instance)).rejects.toBeInstanceOf(ServerUnreachable);
  });

  it("substitutes and encodes path parameters, and sends the query and body", async () => {
    const route = defineRoute({
      method: "post",
      path: "/api/v1/things/:thingId",
      operationId: "postThing",
      description: "A route for the test.",
      access: "public",
      request: {
        params: z.object({ thingId: z.string() }),
        query: z.object({ page: z.number() }),
        body: z.object({ name: z.string() }),
      },
      responses: { 201: z.object({ ok: z.boolean() }) },
    });
    const fetchMock = stubFetch(Response.json({ ok: true }, { status: 201 }));
    await expect(
      callRoute(route, { params: { thingId: "a/b c" }, query: { page: 2 }, body: { name: "x" } }),
    ).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/things/a%2Fb%20c?page=2");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe('{"name":"x"}');
  });
});
