// Samples the server's memory from the host, through `podman exec`, with no endpoint or code in the
// app: /proc and the cgroups every 5 s, and V8's heap from a diagnostic report every 30 s, which
// the container's drop-in has Node write on SIGUSR2. Only shell tools run in the container besides
// the server, and in its own cgroup, not the service's.
import { execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import {
  parseDiagnosticReport,
  parseMemoryOutput,
  type HeapSample,
  type MemorySample,
} from "./samples.ts";

const run = promisify(execFile);

const SERVICE = "nothomealone";
/** Where the drop-in's NODE_OPTIONS has Node write its reports. */
const REPORT_DIRECTORY = "/var/lib/nothomealone/reports";

const MEMORY_SCRIPT = `
pid=$(systemctl show -p MainPID --value ${SERVICE})
echo "MainPID=$pid"
[ "$pid" != 0 ] && grep -E '^(VmRSS|VmHWM|RssAnon|RssFile|RssShmem):' "/proc/$pid/status"
systemctl show ${SERVICE} -p MemoryCurrent -p MemoryPeak
echo "ContainerMemoryCurrent=$(cat /sys/fs/cgroup/memory.current)"
echo "ContainerMemoryPeak=$(cat /sys/fs/cgroup/memory.peak 2>/dev/null)"
true
`;

// Removes the last report, so the one this signal makes is the only one there, and prints its path
// once Node has created it.
const REPORT_SCRIPT = `
set -e
rm -f ${REPORT_DIRECTORY}/report.*.json
systemctl kill --kill-whom=main -s SIGUSR2 ${SERVICE}
for i in $(seq 1 120); do
  f=$(ls ${REPORT_DIRECTORY}/report.*.json 2>/dev/null | head -n 1 || true)
  [ -n "$f" ] && echo "$f" && exit 0
  sleep 0.5
done
echo "Node wrote no diagnostic report" >&2
exit 1
`;
/** How long to wait for Node to finish writing a report; under emulation it writes in slow chunks. */
const REPORT_COMPLETE_TRIES = 60;
const REPORT_COMPLETE_WAIT_MS = 1000;

export interface SamplerOptions {
  readonly container: string;
  /** When the baseline started, as performance.now() gave it, for each sample's `t`. */
  readonly startedAt: number;
  readonly memoryEveryMs: number;
  readonly heapEveryMs: number;
  readonly onSample: (sample: MemorySample | HeapSample) => void;
  readonly onError: (message: string) => void;
}

async function inContainer(container: string, script: string): Promise<string> {
  const { stdout } = await run("podman", ["exec", container, "sh", "-c", script], {
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

function now(startedAt: number): { t: number; at: string } {
  return { t: (performance.now() - startedAt) / 1000, at: new Date().toISOString() };
}

/** Samples the server once, memory and heap, as {@link startSampler} does on its timers. */
export async function sampleMemory(options: SamplerOptions): Promise<MemorySample> {
  const time = now(options.startedAt);
  return parseMemoryOutput(await inContainer(options.container, MEMORY_SCRIPT), time);
}

export async function sampleHeap(options: SamplerOptions): Promise<HeapSample> {
  const time = now(options.startedAt);
  const path = (await inContainer(options.container, REPORT_SCRIPT)).trim();
  try {
    return await readWholeReport(options.container, path, time);
  } finally {
    await inContainer(options.container, `rm -f '${path}'`);
  }
}

/**
 * Reads the report until it parses: a report is one JSON object, so a part-written one never
 * does, while its size can stand still between Node's buffered writes.
 */
async function readWholeReport(
  container: string,
  path: string,
  time: { readonly t: number; readonly at: string },
): Promise<HeapSample> {
  for (let tries = 1; ; tries++) {
    const text = await inContainer(container, `cat '${path}'`);
    try {
      return parseDiagnosticReport(text, time);
    } catch (error) {
      if (!(error instanceof SyntaxError) || tries >= REPORT_COMPLETE_TRIES) throw error;
      await setTimeout(REPORT_COMPLETE_WAIT_MS);
    }
  }
}

/**
 * Samples on two timers until stopped. A sample that is still running when its timer fires again
 * is not started twice, as emulation can make `podman exec` slow.
 */
export function startSampler(options: SamplerOptions): () => Promise<void> {
  const running = new Set<Promise<void>>();
  const every = (intervalMs: number, sample: () => Promise<MemorySample | HeapSample>) => {
    let busy = false;
    const tick = () => {
      if (busy) return;
      busy = true;
      const work = sample()
        .then(options.onSample, (error: unknown) =>
          options.onError(error instanceof Error ? error.message : String(error)),
        )
        .finally(() => {
          busy = false;
          running.delete(work);
        });
      running.add(work);
    };
    tick();
    return setInterval(tick, intervalMs);
  };
  const timers = [
    every(options.memoryEveryMs, () => sampleMemory(options)),
    every(options.heapEveryMs, () => sampleHeap(options)),
  ];
  return async () => {
    for (const timer of timers) clearInterval(timer);
    await Promise.all(running);
  };
}
