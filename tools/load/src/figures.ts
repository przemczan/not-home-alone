// The baseline's steps and the figures read from their samples (the memory baseline ADR's table).
import type { ProfileName } from "./arguments.ts";
import type { MemorySample, PhaseMark, Sample } from "./samples.ts";
import { maximum, median } from "./stats.ts";

export type PhaseLoad =
  | { readonly kind: "rest" }
  | { readonly kind: "profile"; readonly profile: ProfileName }
  | { readonly kind: "idle-sockets"; readonly sockets: number };

export interface Phase {
  readonly name: string;
  readonly seconds: number;
  readonly load: PhaseLoad;
}

export const IDLE_SOCKETS = 200;

/**
 * Idle after start's window: longer than the 30 s between heap reports, so it holds at least one,
 * which a window of exactly 30 s can miss by a few ms. The server settles within 15 s of its start.
 */
const IDLE_AFTER_START_WINDOW_SECONDS = 45;

/** The steps in order; the family is seeded between the first and the second. */
export const phases: readonly Phase[] = [
  { name: "idle-after-start", seconds: 60, load: { kind: "rest" } },
  { name: "warm-up", seconds: 300, load: { kind: "profile", profile: "family" } },
  { name: "rest-after-warm-up", seconds: 120, load: { kind: "rest" } },
  { name: "steady", seconds: 1200, load: { kind: "profile", profile: "family" } },
  { name: "rest-before-sockets", seconds: 60, load: { kind: "rest" } },
  { name: "idle-sockets", seconds: 120, load: { kind: "idle-sockets", sockets: IDLE_SOCKETS } },
  { name: "stress", seconds: 600, load: { kind: "profile", profile: "stress" } },
  { name: "idle-after-load", seconds: 300, load: { kind: "rest" } },
];

export const metrics = [
  "vmRss",
  "rssAnon",
  "rssFile",
  "serviceMemoryCurrent",
  "containerMemoryCurrent",
  "heapUsed",
  "heapTotal",
  "external",
] as const;

export type Metric = (typeof metrics)[number];

/** Each metric in bytes; null where no sample in the window gave it. */
export type Figure = Readonly<Record<Metric, number | null>>;

export interface Figures {
  readonly idleAfterStart: Figure;
  readonly idleAfterWarmUp: Figure;
  /** The median of the steady family load's last 15 of 20 minutes. */
  readonly steady: Figure;
  readonly peak: Figure;
  /** What one more open socket holds: the 200 idle sockets' figure less the rest before, / 200. */
  readonly perSocket: Figure;
  readonly stressPeak: Figure;
  readonly idleAfterLoad: Figure;
  /** VmHWM, the most the server held at any time, at the end of the family and stress loads. */
  readonly highWaterMark: { readonly steady: number | null; readonly stress: number | null };
}

interface Window {
  readonly from: number;
  readonly to: number;
}

function phaseWindow(samples: readonly Sample[], name: string): Window {
  const marks = samples.filter(
    (sample): sample is PhaseMark => sample.kind === "phase" && sample.name === name,
  );
  const start = marks.find((mark) => mark.event === "start");
  const end = marks.find((mark) => mark.event === "end");
  if (start === undefined || end === undefined) throw new Error(`The samples lack phase ${name}`);
  return { from: start.t, to: end.t };
}

/** The phase's last `seconds`, or all of it when it is shorter. */
function lastOf(window: Window, seconds: number): Window {
  return { from: Math.max(window.from, window.to - seconds), to: window.to };
}

function valuesIn(samples: readonly Sample[], window: Window, metric: Metric): number[] {
  const values: number[] = [];
  for (const sample of samples) {
    if (sample.kind === "phase" || sample.t < window.from || sample.t > window.to) continue;
    const value = (sample as Partial<Record<Metric, number | null>>)[metric];
    if (typeof value === "number") values.push(value);
  }
  return values;
}

function figure(
  samples: readonly Sample[],
  window: Window,
  statistic: (values: readonly number[]) => number | undefined,
): Figure {
  return eachMetric((metric) => statistic(valuesIn(samples, window, metric)) ?? null);
}

function perSocket(loaded: Figure, rest: Figure, sockets: number): Figure {
  return eachMetric((metric) => {
    const a = loaded[metric];
    const b = rest[metric];
    return a === null || b === null ? null : (a - b) / sockets;
  });
}

function eachMetric(valueOf: (metric: Metric) => number | null): Figure {
  return {
    vmRss: valueOf("vmRss"),
    rssAnon: valueOf("rssAnon"),
    rssFile: valueOf("rssFile"),
    serviceMemoryCurrent: valueOf("serviceMemoryCurrent"),
    containerMemoryCurrent: valueOf("containerMemoryCurrent"),
    heapUsed: valueOf("heapUsed"),
    heapTotal: valueOf("heapTotal"),
    external: valueOf("external"),
  };
}

function lastHighWaterMark(samples: readonly Sample[], window: Window): number | null {
  const marks = samples.filter(
    (sample): sample is MemorySample =>
      sample.kind === "memory" && sample.t >= window.from && sample.t <= window.to,
  );
  return maximum(marks.flatMap((sample) => (sample.vmHwm === null ? [] : [sample.vmHwm]))) ?? null;
}

/**
 * Reads the baseline's figures from its samples and phase marks. `scale` is the run's time scale,
 * which shortens the windows as it shortened the phases.
 */
export function computeFigures(samples: readonly Sample[], scale = 1): Figures {
  const window = (name: string) => phaseWindow(samples, name);
  const last = (name: string, seconds: number) => lastOf(window(name), seconds * scale);
  const restBeforeSockets = figure(samples, last("rest-before-sockets", 30), median);
  const withSockets = figure(samples, last("idle-sockets", 60), median);
  return {
    idleAfterStart: figure(
      samples,
      last("idle-after-start", IDLE_AFTER_START_WINDOW_SECONDS),
      median,
    ),
    idleAfterWarmUp: figure(samples, last("rest-after-warm-up", 60), median),
    steady: figure(samples, last("steady", 900), median),
    peak: figure(samples, window("steady"), maximum),
    perSocket: perSocket(withSockets, restBeforeSockets, IDLE_SOCKETS),
    stressPeak: figure(samples, window("stress"), maximum),
    idleAfterLoad: figure(samples, last("idle-after-load", 60), median),
    highWaterMark: {
      steady: lastHighWaterMark(samples, window("steady")),
      stress: lastHighWaterMark(samples, window("stress")),
    },
  };
}
