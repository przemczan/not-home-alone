import { describe, expect, it } from "vitest";
import { computeFigures, IDLE_SOCKETS, phaseNames, phases } from "./figures.ts";
import type { HeapSample, MemorySample, Sample } from "./samples.ts";

const MIB = 1024 * 1024;

function memory(t: number, rssMiB: number, hwmMiB = rssMiB): MemorySample {
  return {
    kind: "memory",
    t,
    at: "",
    mainPid: 1,
    vmRss: rssMiB * MIB,
    vmHwm: hwmMiB * MIB,
    rssAnon: null,
    rssFile: null,
    rssShmem: null,
    serviceMemoryCurrent: rssMiB * MIB + MIB,
    serviceMemoryPeak: null,
    containerMemoryCurrent: null,
    containerMemoryPeak: null,
  };
}

function heap(t: number, usedMiB: number): HeapSample {
  return {
    kind: "heap",
    t,
    at: "",
    heapUsed: usedMiB * MIB,
    heapTotal: 2 * usedMiB * MIB,
    heapCommitted: 2 * usedMiB * MIB,
    heapLimit: 1024 * MIB,
    external: null,
  };
}

/** The media step lasts as long as its files take; the tests give it a minute. */
const MEDIA_SECONDS = 60;

/**
 * Every phase back to back at its full length (the media step's {@link MEDIA_SECONDS}), with a memory sample each second whose RSS
 * `rssAt(phase, secondsIntoPhase)` gives, and a heap sample every 30 s.
 */
function run(rssAt: (phase: string, second: number) => number): Sample[] {
  const samples: Sample[] = [];
  let t = 0;
  for (const phase of phases) {
    const seconds = phase.load.kind === "media" ? MEDIA_SECONDS : phase.seconds;
    samples.push({ kind: "phase", t, at: "", name: phase.name, event: "start" });
    for (let second = 0; second <= seconds; second++) {
      const rss = rssAt(phase.name, second);
      samples.push(memory(t + second, rss));
      if (second % 30 === 0) samples.push(heap(t + second, rss / 4));
    }
    t += seconds;
    samples.push({ kind: "phase", t, at: "", name: phase.name, event: "end" });
  }
  return samples;
}

describe("computeFigures", () => {
  const levels: Record<string, number> = {
    "idle-after-start": 60,
    "warm-up": 90,
    "rest-after-warm-up": 80,
    steady: 100,
    "rest-before-sockets": 82,
    "idle-sockets": 82 + 40,
    stress: 150,
    media: 120,
    "idle-after-load": 85,
  };

  it("reads each figure from its step's window", () => {
    const figures = computeFigures(run((phase) => levels[phase] ?? 0));
    expect(figures.idleAfterStart?.vmRss).toBe(60 * MIB);
    expect(figures.idleAfterWarmUp?.vmRss).toBe(80 * MIB);
    expect(figures.steady?.vmRss).toBe(100 * MIB);
    expect(figures.steady?.serviceMemoryCurrent).toBe(101 * MIB);
    expect(figures.steady?.heapUsed).toBe(25 * MIB);
    expect(figures.steady?.heapTotal).toBe(50 * MIB);
    expect(figures.stressPeak?.vmRss).toBe(150 * MIB);
    expect(figures.idleAfterLoad?.vmRss).toBe(85 * MIB);
    expect(figures.steady?.rssAnon).toBeNull();
  });

  it("gives the cost of one socket as the 200 sockets' rise over the rest before them", () => {
    const figures = computeFigures(run((phase) => levels[phase] ?? 0));
    expect(figures.perSocket?.vmRss).toBeCloseTo((40 * MIB) / IDLE_SOCKETS);
    expect(figures.perSocket?.heapUsed).toBeCloseTo((10 * MIB) / IDLE_SOCKETS);
    expect(figures.perSocket?.rssAnon).toBeNull();
  });

  it("takes steady as the median of the last 15 minutes and peak as the whole load's most", () => {
    // 20 minutes climbing from 100 MiB, then level at 130 MiB, with one spike.
    const figures = computeFigures(
      run((phase, second) => {
        if (phase !== "steady") return levels[phase] ?? 0;
        if (second === 700) return 180;
        return second < 300 ? 100 + second / 10 : 130;
      }),
    );
    expect(figures.steady?.vmRss).toBe(130 * MIB);
    expect(figures.peak?.vmRss).toBe(180 * MIB);
    expect(figures.highWaterMark.steady).toBe(180 * MIB);
  });

  it("finds idle after start's heap report when the reports fall just outside its last 30 s", () => {
    // As in a real run: the sampler starts with the first step and reports every 30 s, a few ms
    // late, and the step's end mark comes a few ms later still.
    const samples = run((phase) => levels[phase] ?? 0)
      .filter((sample) => sample.kind !== "heap")
      .map((sample) => (sample.kind === "phase" ? { ...sample, t: sample.t + 0.011 } : sample));
    const reports: Sample[] = [heap(0.004, 50), heap(30.009, 15), heap(60.029, 16)];
    expect(computeFigures([...samples, ...reports]).idleAfterStart?.heapUsed).toBe(15 * MIB);
  });

  it("shortens the windows by the time scale", () => {
    const scale = 0.1;
    const samples = run((phase) => levels[phase] ?? 0).map((sample) => ({
      ...sample,
      t: sample.t * scale,
    }));
    expect(computeFigures(samples, scale).steady?.vmRss).toBe(100 * MIB);
  });

  it("takes the media step's peak and its high-water mark", () => {
    const figures = computeFigures(
      run((phase, second) => {
        if (phase !== "media") return levels[phase] ?? 0;
        return second === 30 ? 210 : 120;
      }),
    );
    expect(figures.mediaPeak?.vmRss).toBe(210 * MIB);
    expect(figures.mediaPeak?.heapUsed).toBe((210 / 4) * MIB);
    expect(figures.highWaterMark.media).toBe(210 * MIB);
    expect(figures.stressPeak?.vmRss).toBe(150 * MIB);
  });

  it("reads only the figures of the steps run", () => {
    const samples = run((phase) => (phase === "media" ? 120 : 50)).filter(
      (sample) => sample.kind !== "phase" || sample.name === "media",
    );
    const figures = computeFigures(samples, 1, ["media"]);
    expect(figures.mediaPeak?.vmRss).toBe(120 * MIB);
    expect(figures.steady).toBeUndefined();
    expect(figures.perSocket).toBeUndefined();
    expect(figures.highWaterMark).toEqual({ steady: null, stress: null, media: 120 * MIB });
  });

  it("lists the steps in the order they run, media after stress", () => {
    expect(phases.map((phase) => phase.name)).toEqual(phaseNames);
    expect(phaseNames.indexOf("media")).toBe(phaseNames.indexOf("stress") + 1);
  });

  it("refuses samples without a step's marks", () => {
    expect(() => computeFigures([memory(0, 1)])).toThrow("The samples lack phase");
  });
});
