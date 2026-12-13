import { createServer, type Server } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { serviceAddress, serviceHealthCheck, type HealthTimings } from "./health.ts";
import { helperPaths, type HelperPaths } from "./paths.ts";
import type { Runner } from "./runner.ts";

const TIMINGS: HealthTimings = {
  readyWithinMs: 300,
  pollEveryMs: 10,
  stayUpForMs: 50,
  requestTimeoutMs: 200,
};

let root: string;
let paths: HelperPaths;
let server: Server;
let release: string;
let healthStatus: number;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "health-"));
  paths = helperPaths(root);
  release = "1.3.0";
  healthStatus = 200;
  server = createServer((request, response) => {
    if (request.url === "/api/v1/health") {
      response.writeHead(healthStatus).end(JSON.stringify({ status: "ok" }));
    } else if (request.url === "/api/meta") {
      response.writeHead(200).end(JSON.stringify({ apiVersions: [{ version: "v1" }], release }));
    } else {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The server has no port");
  const { port } = address;
  await mkdir(join(paths.configFile, ".."), { recursive: true });
  await writeFile(paths.configFile, `# settings\nLISTEN_PORT="${port}"\n`);
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
});

/** systemctl show's answers, one per call, the last one repeated. */
function unitAnswers(...answers: string[]): { runner: Runner; calls: string[][] } {
  const calls: string[][] = [];
  const runner: Runner = (argv) => {
    calls.push([...argv]);
    const stdout = answers[Math.min(calls.length - 1, answers.length - 1)] ?? "";
    return Promise.resolve({ exitCode: 0, stdout });
  };
  return { runner, calls };
}

const ACTIVE = "ActiveState=active\nNRestarts=0\n";

describe("serviceHealthCheck", () => {
  it("is healthy once the service answers as the version and stays up", async () => {
    const { runner, calls } = unitAnswers(ACTIVE);

    expect(await serviceHealthCheck({ paths, runner, timings: TIMINGS })("1.3.0")).toEqual({
      healthy: true,
    });
    expect(calls[0]).toEqual([
      "systemctl",
      "show",
      "-p",
      "ActiveState",
      "-p",
      "NRestarts",
      "nothomealone.service",
    ]);
    expect(calls.length).toBeGreaterThan(1);
  });

  it("is unhealthy when /api/meta names another release", async () => {
    release = "1.2.3";
    const { runner } = unitAnswers(ACTIVE);

    expect(await serviceHealthCheck({ paths, runner, timings: TIMINGS })("1.3.0")).toMatchObject({
      healthy: false,
    });
  });

  it("is unhealthy when the health endpoint doesn't answer 200", async () => {
    healthStatus = 503;
    const { runner } = unitAnswers(ACTIVE);

    expect(await serviceHealthCheck({ paths, runner, timings: TIMINGS })("1.3.0")).toMatchObject({
      healthy: false,
    });
  });

  it("is unhealthy when systemd restarts the service after it answered", async () => {
    const { runner } = unitAnswers(ACTIVE, "ActiveState=active\nNRestarts=1\n");

    expect(await serviceHealthCheck({ paths, runner, timings: TIMINGS })("1.3.0")).toMatchObject({
      healthy: false,
      detail: expect.stringContaining("restarted") as unknown,
    });
  });

  it("is unhealthy when the service stops after it answered", async () => {
    const { runner } = unitAnswers(ACTIVE, "ActiveState=failed\nNRestarts=0\n");

    expect(await serviceHealthCheck({ paths, runner, timings: TIMINGS })("1.3.0")).toMatchObject({
      healthy: false,
    });
  });
});

describe("serviceAddress", () => {
  it("is 127.0.0.1 on the default port without config.env, and [::1] for IPv6 loopback", async () => {
    expect(await serviceAddress(join(root, "missing.env"))).toBe("http://127.0.0.1:8470");
    await writeFile(paths.configFile, "LISTEN_HOST=::1\nLISTEN_PORT=9000\n");
    expect(await serviceAddress(paths.configFile)).toBe("http://[::1]:9000");
  });
});
