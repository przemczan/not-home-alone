import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pino } from "pino";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyReady } from "./systemd-notify.ts";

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
