import { describe, expect, it } from "vitest";
import { parseDiagnosticReport, parseMemoryOutput } from "./samples.ts";

const time = { t: 12.5, at: "2026-12-12T10:00:00.000Z" };

describe("parseMemoryOutput", () => {
  it("reads /proc's kB figures and systemd's and the cgroup's bytes", () => {
    const output = [
      "MainPID=812",
      "VmRSS:\t   98304 kB",
      "VmHWM:\t  131072 kB",
      "RssAnon:\t   65536 kB",
      "RssFile:\t   32768 kB",
      "RssShmem:\t       0 kB",
      "MemoryCurrent=104857600",
      "MemoryPeak=146800640",
      "ContainerMemoryCurrent=157286400",
      "ContainerMemoryPeak=209715200",
    ].join("\n");
    expect(parseMemoryOutput(output, time)).toEqual({
      kind: "memory",
      ...time,
      mainPid: 812,
      vmRss: 96 * 1024 * 1024,
      vmHwm: 128 * 1024 * 1024,
      rssAnon: 64 * 1024 * 1024,
      rssFile: 32 * 1024 * 1024,
      rssShmem: 0,
      serviceMemoryCurrent: 104857600,
      serviceMemoryPeak: 146800640,
      containerMemoryCurrent: 157286400,
      containerMemoryPeak: 209715200,
    });
  });

  it("reads null where systemd has no figure or the server isn't running", () => {
    const output = [
      "MainPID=0",
      "MemoryCurrent=[not set]",
      "MemoryPeak=18446744073709551615",
      "ContainerMemoryCurrent=157286400",
      "ContainerMemoryPeak=",
    ].join("\n");
    expect(parseMemoryOutput(output, time)).toMatchObject({
      mainPid: null,
      vmRss: null,
      serviceMemoryCurrent: null,
      serviceMemoryPeak: null,
      containerMemoryCurrent: 157286400,
      containerMemoryPeak: null,
    });
  });
});

describe("parseDiagnosticReport", () => {
  it("keeps the heap figures alone", () => {
    const report = JSON.stringify({
      header: { nodejsVersion: "v24.11.1" },
      javascriptHeap: {
        totalMemory: 30_000_000,
        totalCommittedMemory: 28_000_000,
        usedMemory: 21_000_000,
        memoryLimit: 1_000_000_000,
        externalMemory: 3_000_000,
        heapSpaces: {},
      },
      environmentVariables: { PUBLIC_ORIGIN: "http://127.0.0.1:18080" },
    });
    expect(parseDiagnosticReport(report, time)).toEqual({
      kind: "heap",
      ...time,
      heapUsed: 21_000_000,
      heapTotal: 30_000_000,
      heapCommitted: 28_000_000,
      heapLimit: 1_000_000_000,
      external: 3_000_000,
    });
  });

  it("refuses a report without heap figures", () => {
    expect(() => parseDiagnosticReport("{}", time)).toThrow("no javascriptHeap figures");
  });
});
