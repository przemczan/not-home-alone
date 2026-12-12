import { describe, expect, it } from "vitest";
import { routeFor, type RequestFacts } from "./routes.ts";

const ORIGIN = "https://home.example";
const precached = new Set(["/index.html", "/assets/index-abc123.js", "/manifest.webmanifest"]);

function request(path: string, overrides: Partial<RequestFacts> = {}): RequestFacts {
  return { url: new URL(path, ORIGIN).href, method: "GET", mode: "cors", ...overrides };
}

describe("routeFor", () => {
  it("answers a navigation from the network first", () => {
    expect(routeFor(request("/shopping", { mode: "navigate" }), ORIGIN, precached)).toBe(
      "network-first",
    );
  });

  it("answers a precached file from the cache first, whatever its query", () => {
    expect(routeFor(request("/assets/index-abc123.js"), ORIGIN, precached)).toBe("cache-first");
    expect(routeFor(request("/manifest.webmanifest?v=2"), ORIGIN, precached)).toBe("cache-first");
  });

  it("leaves a file it didn't precache to the network", () => {
    expect(routeFor(request("/assets/other-def456.js"), ORIGIN, precached)).toBe("pass-through");
  });

  it.each(["/api", "/api/v1/session", "/api/v1/live"])("never answers %s", (path) => {
    expect(routeFor(request(path), ORIGIN, precached)).toBe("pass-through");
    expect(routeFor(request(path, { mode: "navigate" }), ORIGIN, precached)).toBe("pass-through");
  });

  it("answers a path that only starts like the API as any other", () => {
    expect(routeFor(request("/apiary", { mode: "navigate" }), ORIGIN, precached)).toBe(
      "network-first",
    );
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "HEAD"])("never answers a %s", (method) => {
    expect(routeFor(request("/index.html", { method }), ORIGIN, precached)).toBe("pass-through");
    expect(routeFor(request("/", { method, mode: "navigate" }), ORIGIN, precached)).toBe(
      "pass-through",
    );
  });

  it("never answers another origin", () => {
    const elsewhere = {
      url: "https://cdn.example/index.html",
      method: "GET",
      mode: "cors",
    } as const;
    expect(routeFor(elsewhere, ORIGIN, precached)).toBe("pass-through");
    expect(routeFor({ ...elsewhere, mode: "navigate" }, ORIGIN, precached)).toBe("pass-through");
  });
});
