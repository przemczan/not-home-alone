// What the sampler records, and how it reads the text the container gives: /proc/<pid>/status,
// `systemctl show`, the container's cgroup files and a Node diagnostic report.
import { z } from "zod";

/** Memory as the kernel counts it, in bytes; null when the container doesn't give it. */
export interface MemorySample {
  readonly kind: "memory";
  /** Seconds since the baseline started. */
  readonly t: number;
  readonly at: string;
  readonly mainPid: number | null;
  /** The server's resident memory now, and the most it has held since it started. */
  readonly vmRss: number | null;
  readonly vmHwm: number | null;
  readonly rssAnon: number | null;
  readonly rssFile: number | null;
  readonly rssShmem: number | null;
  /** The service's cgroup: the server and any child of it, page cache included. */
  readonly serviceMemoryCurrent: number | null;
  readonly serviceMemoryPeak: number | null;
  /** The whole container's cgroup, systemd and journald included, which the 2 GB cap is on. */
  readonly containerMemoryCurrent: number | null;
  readonly containerMemoryPeak: number | null;
}

/** V8's heap from a diagnostic report, in bytes. */
export interface HeapSample {
  readonly kind: "heap";
  readonly t: number;
  readonly at: string;
  readonly heapUsed: number;
  readonly heapTotal: number;
  readonly heapCommitted: number;
  readonly heapLimit: number;
  /** Memory outside the heap that V8 knows of, such as Buffers. */
  readonly external: number | null;
}

export interface PhaseMark {
  readonly kind: "phase";
  readonly t: number;
  readonly at: string;
  readonly name: string;
  readonly event: "start" | "end";
}

export type Sample = MemorySample | HeapSample | PhaseMark;

const KIB = 1024;

function numberOrNull(text: string | undefined): number | null {
  if (text === undefined || !/^\d+$/.test(text.trim())) return null;
  return Number(text.trim());
}

/**
 * Reads the memory script's output: `Key:  123 kB` lines from /proc/<pid>/status and `Key=value`
 * lines from `systemctl show` and the script's own echoes. systemd says `[not set]` or
 * 18446744073709551615 (infinity) when it has no figure, read as null.
 */
export function parseMemoryOutput(
  text: string,
  time: { readonly t: number; readonly at: string },
): MemorySample {
  const status = new Map<string, number>();
  const values = new Map<string, string>();
  for (const line of text.split("\n")) {
    const proc = /^(\w+):\s+(\d+)\s*kB$/.exec(line.trim());
    if (proc?.[1] !== undefined && proc[2] !== undefined) {
      status.set(proc[1], Number(proc[2]) * KIB);
      continue;
    }
    const separator = line.indexOf("=");
    if (separator > 0) values.set(line.slice(0, separator).trim(), line.slice(separator + 1));
  }
  const systemdBytes = (key: string): number | null => {
    const value = numberOrNull(values.get(key));
    return value === null || value > Number.MAX_SAFE_INTEGER ? null : value;
  };
  const mainPid = numberOrNull(values.get("MainPID"));
  return {
    kind: "memory",
    ...time,
    mainPid: mainPid === 0 ? null : mainPid,
    vmRss: status.get("VmRSS") ?? null,
    vmHwm: status.get("VmHWM") ?? null,
    rssAnon: status.get("RssAnon") ?? null,
    rssFile: status.get("RssFile") ?? null,
    rssShmem: status.get("RssShmem") ?? null,
    serviceMemoryCurrent: systemdBytes("MemoryCurrent"),
    serviceMemoryPeak: systemdBytes("MemoryPeak"),
    containerMemoryCurrent: numberOrNull(values.get("ContainerMemoryCurrent")),
    containerMemoryPeak: numberOrNull(values.get("ContainerMemoryPeak")),
  };
}

/** The part of a Node diagnostic report the sampler keeps. */
const diagnosticReportSchema = z.object({
  javascriptHeap: z.object({
    usedMemory: z.number(),
    totalMemory: z.number(),
    totalCommittedMemory: z.number(),
    memoryLimit: z.number(),
    externalMemory: z.number().optional(),
  }),
});

/** Reads the heap from a Node diagnostic report (`--report-on-signal`), keeping nothing else of it. */
export function parseDiagnosticReport(
  text: string,
  time: { readonly t: number; readonly at: string },
): HeapSample {
  const json: unknown = JSON.parse(text);
  const report = diagnosticReportSchema.safeParse(json);
  if (!report.success) throw new Error("The diagnostic report has no javascriptHeap figures");
  const heap = report.data.javascriptHeap;
  return {
    kind: "heap",
    ...time,
    heapUsed: heap.usedMemory,
    heapTotal: heap.totalMemory,
    heapCommitted: heap.totalCommittedMemory,
    heapLimit: heap.memoryLimit,
    external: heap.externalMemory ?? null,
  };
}
