// Runs the memory baseline's steps against a container that runs the release under its systemd
// unit, or a server process on this machine, sampling it from outside all along, and writes the
// figures. container/run-baseline.sh starts the container and calls this; see tools/load/README.md.
//
//   node --conditions=@nothomealone/source tools/load/src/baseline.ts --container NAME --base-url http://127.0.0.1:18080 \
//     --setup-link '<link>' --out tools/load/out/<run> [--steps media]
import { createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  ArgumentsError,
  BASELINE_USAGE,
  parseBaselineArguments,
  profiles,
  type BaselineArguments,
  type LoadProfile,
} from "./arguments.ts";
import {
  computeFigures,
  metrics,
  phases,
  type Figure,
  type Figures,
  type Phase,
} from "./figures.ts";
import { Connections } from "./connections.ts";
import { runLoad } from "./load.ts";
import { describeSamples, runMedia, type MediaReport } from "./media.ts";
import { MEDIA_DIRECTORY } from "./media-samples.ts";
import { containerServer, processServer } from "./sampled-server.ts";
import { startSampler } from "./sampler.ts";
import type { Sample } from "./samples.ts";
import { ensureFamily, type Family } from "./seed.ts";

const MEMORY_EVERY_MS = 5000;
const HEAP_EVERY_MS = 30_000;
const MIB = 1024 * 1024;

function log(line: string): void {
  process.stderr.write(`[${new Date().toISOString()}] ${line}\n`);
}

function profileFor(args: BaselineArguments, name: keyof typeof profiles): LoadProfile {
  return {
    ...profiles[name],
    actionIntervalSeconds:
      name === "family" ? args.familyActionIntervalSeconds : args.stressActionIntervalSeconds,
  };
}

async function runPhase(
  args: BaselineArguments,
  family: Family | undefined,
  connections: Connections | undefined,
  phase: Phase,
  seconds: number,
): Promise<unknown> {
  if (phase.load.kind === "rest") {
    await sleep(seconds * 1000);
    return undefined;
  }
  if (family === undefined) throw new Error(`Step ${phase.name} needs the family seeded`);
  const common = {
    baseUrl: args.baseUrl,
    origin: args.origin,
    family,
    durationSeconds: seconds,
    log,
  };
  if (phase.load.kind === "media") {
    return runMedia({
      baseUrl: args.baseUrl,
      origin: args.origin,
      family,
      directory: MEDIA_DIRECTORY,
      download: args.mediaDownload,
      timeoutSeconds: args.mediaTimeoutSeconds,
      log,
    });
  }
  if (phase.load.kind === "profile") {
    const { profile } = phase.load;
    const [result, use] = await Promise.all([
      runLoad({ ...common, profile: profileFor(args, profile), idleSockets: 0 }),
      connections?.use(profile, seconds),
    ]);
    return use === undefined ? result : { ...result, connections: use };
  }
  return runLoad({
    ...common,
    profile: { ...profiles.family, members: 0, socketsPerMember: 0 },
    idleSockets: phase.load.sockets,
  });
}

function mebibytes(value: number | null): string {
  return value === null ? "–" : (value / MIB).toFixed(1);
}

function table(figures: Readonly<Record<string, Figure | undefined>>): string {
  const header = ["figure", ...metrics].join("\t");
  const rows = Object.entries(figures).flatMap(([name, figure]) =>
    figure === undefined
      ? []
      : [[name, ...metrics.map((metric) => mebibytes(figure[metric]))].join("\t")],
  );
  return `${header}\n${rows.join("\n")}\n`;
}

async function main(): Promise<void> {
  const args = parseBaselineArguments(process.argv.slice(2));
  await mkdir(args.out, { recursive: true });
  const samplesFile = createWriteStream(join(args.out, "samples.jsonl"), { flags: "a" });
  const samples: Sample[] = [];
  const record = (sample: Sample): void => {
    samples.push(sample);
    samplesFile.write(`${JSON.stringify(sample)}\n`);
  };

  const startedAt = performance.now();
  const time = () => ({
    t: (performance.now() - startedAt) / 1000,
    at: new Date().toISOString(),
  });
  const stopSampler = startSampler({
    server:
      args.sampled.kind === "container"
        ? containerServer(args.sampled.name)
        : processServer(args.sampled.pid, args.sampled.reportDirectory),
    startedAt,
    memoryEveryMs: MEMORY_EVERY_MS,
    heapEveryMs: HEAP_EVERY_MS,
    onSample: record,
    onError: (message) => log(`A sample failed: ${message}`),
  });

  const loads: Record<string, unknown> = {};
  let family: Family | undefined;
  let connections: Connections | undefined;
  try {
    for (const phase of phases.filter((candidate) => args.steps.includes(candidate.name))) {
      if (phase.load.kind !== "rest" && family === undefined) {
        log("Seeding the family");
        family = await ensureFamily(
          {
            baseUrl: args.baseUrl,
            origin: args.origin,
            members: profiles.stress.members,
            lists: profiles.stress.lists,
            itemsPerList: profiles.stress.itemsPerList,
            setupLink: args.setupLink,
            familyFile: join(args.out, "family.json"),
          },
          log,
        );
        if (args.connectEverything) {
          connections = await Connections.connect({
            baseUrl: args.baseUrl,
            origin: args.origin,
            family,
            log,
          });
        }
      }
      const seconds = phase.seconds * args.timeScale;
      log(
        phase.load.kind === "media"
          ? `Step ${phase.name}: until every sample has its copies`
          : `Step ${phase.name}: ${String(Math.round(seconds))} s`,
      );
      record({ kind: "phase", ...time(), name: phase.name, event: "start" });
      // A step whose load fails still ends and the steps after it still run: the memory samples
      // are the baseline, and an hour's run shouldn't be lost to one load report.
      let result: unknown;
      try {
        result = await runPhase(args, family, connections, phase, seconds);
      } catch (error) {
        const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
        log(`Step ${phase.name} failed: ${message}`);
        loads[phase.name] = { failed: message };
      }
      record({ kind: "phase", ...time(), name: phase.name, event: "end" });
      if (result !== undefined) {
        loads[phase.name] = result;
        await writeFile(join(args.out, `load-${phase.name}.json`), JSON.stringify(result, null, 2));
      }
    }
    if (connections !== undefined) {
      const report = await connections.report();
      loads["connections"] = report;
      await writeFile(join(args.out, "connections.json"), JSON.stringify(report, null, 2));
    }
  } finally {
    await stopSampler();
    // The figures shouldn't be lost to a server that no longer answers; the next run ends the rest.
    await connections?.end().catch((error: unknown) => {
      log(
        `Ending the connections failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
    await new Promise((resolve) => samplesFile.end(resolve));
  }

  const figures = computeFigures(samples, args.timeScale, args.steps);
  await writeFile(
    join(args.out, "figures.json"),
    `${JSON.stringify({ timeScale: args.timeScale, steps: args.steps, figures, loads }, null, 2)}\n`,
  );
  const { highWaterMark, ...rows } = figures;
  process.stdout.write(table(rows));
  const marks = highWaterMarks(highWaterMark);
  if (marks !== undefined) process.stdout.write(`${marks}\n`);
  const media = loads["media"];
  if (isMediaReport(media)) process.stdout.write(`${describeSamples(media)}\n`);
}

/** VmHWM at the end of each step that has one and ran; undefined when none ran. */
function highWaterMarks(marks: Figures["highWaterMark"]): string | undefined {
  const ran = Object.entries(marks).filter(([, value]) => value !== null);
  if (ran.length === 0) return undefined;
  return `VmHWM at the end of ${ran.map(([step, value]) => `${step} ${mebibytes(value)} MiB`).join(", of ")}`;
}

function isMediaReport(load: unknown): load is MediaReport {
  return typeof load === "object" && load !== null && "files" in load;
}

try {
  await main();
} catch (error) {
  if (error instanceof ArgumentsError) {
    process.stderr.write(`${error.message}\n\n${BASELINE_USAGE}\n`);
  } else {
    process.stderr.write(
      `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
    );
  }
  process.exitCode = 1;
}
