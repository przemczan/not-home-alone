import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pino } from "pino";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extendingStartTimeout, notifyReady } from "./systemd-notify.ts";

// Stands in for systemd-notify: writes its arguments and NOTIFY_SOCKET to the file it is given.
const RECORDER = `require("node:fs").writeFileSync(process.argv[1], JSON.stringify({ args: process.argv.slice(2), socket: process.env.NOTIFY_SOCKET }))`;

describe("notifyReady", () => {
  let folder: string;
  let record: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-notify-"));
    record = join(folder, "record.json");
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  const recorder = (...args: string[]) => ({
    command: process.execPath,
    args: ["-e", RECORDER, record, ...args],
  });

  it("does nothing without NOTIFY_SOCKET", async () => {
    await notifyReady({ environment: {}, logger: pino({ level: "silent" }), ...recorder() });

    await expect(readFile(record, "utf8")).rejects.toThrow(/ENOENT/);
  });

  it("runs the notifier with the socket systemd gave", async () => {
    await notifyReady({
      environment: { NOTIFY_SOCKET: "/run/systemd/notify" },
      logger: pino({ level: "silent" }),
      ...recorder("--ready"),
    });

    expect(JSON.parse(await readFile(record, "utf8"))).toEqual({
      args: ["--ready"],
      socket: "/run/systemd/notify",
    });
  });

  it("logs a failing notifier instead of throwing", async () => {
    const logger = pino({ level: "silent" });
    const warn = vi.spyOn(logger, "warn");

    await notifyReady({
      environment: { NOTIFY_SOCKET: "/run/systemd/notify" },
      logger,
      command: join(folder, "no-such-program"),
    });

    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("extendingStartTimeout", () => {
  let folder: string;
  let record: string;
  let notifier: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-notify-"));
    record = join(folder, "record.txt");
    notifier = join(folder, "notifier.sh");
    await writeFile(notifier, `#!/bin/sh\necho "$@" >> '${record}'\n`);
    await chmod(notifier, 0o700);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await rm(folder, { recursive: true, force: true });
  });

  it("asks systemd for more time while the step runs, and answers the step's result", async () => {
    const result = await extendingStartTimeout(
      {
        environment: { NOTIFY_SOCKET: "/run/systemd/notify" },
        logger: pino({ level: "silent" }),
        command: notifier,
      },
      async () => {
        await vi.waitFor(async () => {
          expect(await readFile(record, "utf8")).toBe("EXTEND_TIMEOUT_USEC=60000000\n");
        });
        return "moved";
      },
    );

    expect(result).toBe("moved");
  });

  it("stops asking once the step fails", async () => {
    vi.useFakeTimers();
    const clearInterval = vi.spyOn(globalThis, "clearInterval");

    await expect(
      extendingStartTimeout({ environment: {}, logger: pino({ level: "silent" }) }, () =>
        Promise.reject(new Error("stopped")),
      ),
    ).rejects.toThrow("stopped");

    expect(clearInterval).toHaveBeenCalledOnce();
  });
});
