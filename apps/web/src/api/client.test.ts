import {
  accountsRoutes,
  defineRoute,
  platformRoutes,
  problemMediaType,
  problemTypes,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  ApiProblem,
  ServerUnreachable,
  callRoute,
  setSignInConfirmer,
  type SignInConfirmer,
} from "./client.ts";

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(response));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function problemResponse(type: string, status: number): Response {
  return new Response(JSON.stringify({ type, title: "Problem", status }), {
    status,
    headers: { "content-type": problemMediaType },
  });
}

let removeConfirmer: (() => void) | undefined;

afterEach(() => {
  removeConfirmer?.();
  removeConfirmer = undefined;
  vi.unstubAllGlobals();
});

describe("callRoute", () => {
  it("returns the parsed answer", async () => {
    const fetchMock = stubFetch(Response.json({ defaultLanguage: "en", demoMode: false }));
    await expect(callRoute(platformRoutes.instance)).resolves.toEqual({
      defaultLanguage: "en",
      demoMode: false,
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/instance");
    expect(init?.method).toBe("GET");
  });

  it("marks every request as the app's own", async () => {
    const fetchMock = stubFetch(
      Response.json({ signedIn: false, needsSetup: false, secondFactorPending: null }),
    );
    await callRoute(accountsRoutes.signOut);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).get("X-NHA-Request")).toBe("1");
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

describe("callRoute when a route needs a recent sign-in", () => {
  const member = { username: "ola", displayName: "Ola", role: "child" } as const;
  const added = {
    member: {
      id: "4f1c1d1e-8a43-4c55-9d43-56b1b33c2a11",
      username: "ola",
      displayName: "Ola",
      role: "child",
      isAdmin: false,
      state: "setup-pending",
      colour: "green",
      customColour: null,
      avatarUrl: null,
      birthday: null,
    },
    setupLink: { url: "https://home.example/setup#token", expiresAt: "2026-12-19T10:00:00.000Z" },
  };

  it("asks for the password and sends the request once more", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(problemResponse(problemTypes.recentSignInRequired, 403))
      .mockResolvedValueOnce(Response.json(added, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const confirmer = vi.fn<SignInConfirmer>(() => Promise.resolve(true));
    removeConfirmer = setSignInConfirmer(confirmer);

    await expect(callRoute(accountsRoutes.addMember, { body: member })).resolves.toEqual(added);
    expect(confirmer).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify(member));
  });

  it("fails as before when the member declines", async () => {
    const fetchMock = stubFetch(problemResponse(problemTypes.recentSignInRequired, 403));
    removeConfirmer = setSignInConfirmer(() => Promise.resolve(false));

    const error = await callRoute(accountsRoutes.addMember, { body: member }).catch(
      (caught: unknown) => caught,
    );
    if (!(error instanceof ApiProblem)) throw new Error("Expected an ApiProblem.");
    expect(error.problem.type).toBe(problemTypes.recentSignInRequired);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("retries only once", async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(problemResponse(problemTypes.recentSignInRequired, 403)),
    );
    vi.stubGlobal("fetch", fetchMock);
    const confirmer = vi.fn<SignInConfirmer>(() => Promise.resolve(true));
    removeConfirmer = setSignInConfirmer(confirmer);

    await expect(callRoute(accountsRoutes.addMember, { body: member })).rejects.toBeInstanceOf(
      ApiProblem,
    );
    expect(confirmer).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("asks once for requests that need it at the same time", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", () => {
      calls += 1;
      return Promise.resolve(
        calls <= 2
          ? problemResponse(problemTypes.recentSignInRequired, 403)
          : Response.json(added, { status: 201 }),
      );
    });
    // The member takes a moment to answer, so both requests are waiting by then.
    const confirmer = vi.fn<SignInConfirmer>(
      () =>
        new Promise<boolean>((resolve) => {
          setTimeout(() => {
            resolve(true);
          }, 20);
        }),
    );
    removeConfirmer = setSignInConfirmer(confirmer);

    await Promise.all([
      callRoute(accountsRoutes.addMember, { body: member }),
      callRoute(accountsRoutes.addMember, { body: member }),
    ]);
    expect(confirmer).toHaveBeenCalledOnce();
  });

  it("fails as before when nothing can ask for the password", async () => {
    stubFetch(problemResponse(problemTypes.recentSignInRequired, 403));
    await expect(callRoute(accountsRoutes.addMember, { body: member })).rejects.toBeInstanceOf(
      ApiProblem,
    );
  });
});
