import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { registerSecurityHeaders } from "./security-headers.ts";

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function policyWith(extraOrigins?: () => readonly string[]): Promise<string> {
  app = Fastify();
  await registerSecurityHeaders(app, extraOrigins === undefined ? {} : { extraOrigins });
  app.get("/", () => "ok");
  const response = await app.inject({ method: "GET", url: "/" });
  return String(response.headers["content-security-policy"]);
}

describe("the Content Security Policy", () => {
  it("allows only the instance itself, and data URLs for images, by default", async () => {
    const policy = await policyWith();

    expect(policy).toContain("connect-src 'self';");
    expect(policy).toContain("img-src 'self' data:;");
    expect(policy).toContain("worker-src 'self';");
  });

  it("adds the extra origins to connect-src and img-src alone, asked for every answer", async () => {
    let origins: readonly string[] = [];
    const policy = await policyWith(() => origins);
    expect(policy).toContain("connect-src 'self';");

    origins = ["https://tiles.openfreemap.org"];
    const response = await app?.inject({ method: "GET", url: "/" });
    const changed = String(response?.headers["content-security-policy"]);

    expect(changed).toContain("connect-src 'self' https://tiles.openfreemap.org;");
    expect(changed).toContain("img-src 'self' data: https://tiles.openfreemap.org;");
    expect(changed).toContain("script-src 'self';");
    expect(changed).toContain("worker-src 'self';");
    expect(changed).toContain("default-src 'self';");
  });
});
