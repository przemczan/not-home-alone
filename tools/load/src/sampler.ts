// Samples the server's memory from outside, with no endpoint or code in the app: /proc and the
// cgroups every 5 s, and V8's heap every 30 s, from the diagnostic report Node writes on SIGUSR2.
import { setTimeout } from "node:timers/promises";
import type { SampledServer } from "./sampled-server.ts";
import {
  parseDiagnosticReport,
  parseMemoryOutput,
  type HeapSample,
  type MemorySample,
} from "./samples.ts";

/** How long to wait for Node to finish writing a report; under emulation it writes in slow chunks. */
const REPORT_COMPLETE_TRIES = 60;
const REPORT_COMPLETE_WAIT_MS = 1000;

export interface SamplerOptions {
  readonly server: SampledServer;
  /** When the baseline started, as performance.now() gave it, for each sample's `t`. */
  readonly startedAt: number;
  readonly memoryEveryMs: number;
  readonly heapEveryMs: number;
  readonly onSample: (sample: MemorySample | HeapSample) => void;
  readonly onError: (message: string) => void;
}

function now(startedAt: number): { t: number; at: string } {
  return { t: (performance.now() - startedAt) / 1000, at: new Date().toISOString() };
}

/** Samples the server once, memory and heap, as {@link startSampler} does on its timers. */
export async function sampleMemory(options: SamplerOptions): Promise<MemorySample> {
  const time = now(options.startedAt);
  return parseMemoryOutput(await options.server.readMemory(), time);
}

export async function sampleHeap(options: SamplerOptions): Promise<HeapSample> {
  const time = now(options.startedAt);
  const path = await options.server.writeReport();
  try {
    return await readWholeReport(options.server, path, time);
  } finally {
    await options.server.removeReport(path);
  }
}

/**
 * Reads the report until it parses: a report is one JSON object, so a part-written one never
 * does, while its size can stand still between Node's buffered writes.
 */
async function readWholeReport(
  server: SampledServer,
  path: string,
  time: { readonly t: number; readonly at: string },
): Promise<HeapSample> {
  for (let tries = 1; ; tries++) {
    const text = await server.readReport(path);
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
