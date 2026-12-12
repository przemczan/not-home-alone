// Runs the memory baseline's steps against a container that runs the release under its systemd
// unit, sampling it from the host all along, and writes the figures. container/run-baseline.sh
// starts the container and calls this; see tools/load/README.md.
//
//   node --conditions=@nothomealone/source tools/load/src/baseline.ts --container NAME --base-url http://127.0.0.1:18080 \
//     --setup-link '<link>' --out tools/load/out/<run>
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
import { computeFigures, metrics, phases, type Figure, type Phase } from "./figures.ts";
import { runLoad } from "./load.ts";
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
  if (phase.load.kind === "profile") {
    return runLoad({ ...common, profile: profileFor(args, phase.load.profile), idleSockets: 0 });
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

function table(figures: Readonly<Record<string, Figure>>): string {
  const header = ["figure", ...metrics].join("\t");
  const rows = Object.entries(figures).map(([name, figure]) =>
    [name, ...metrics.map((metric) => mebibytes(figure[metric]))].join("\t"),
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
    container: args.container,
    startedAt,
    memoryEveryMs: MEMORY_EVERY_MS,
    heapEveryMs: HEAP_EVERY_MS,
    onSample: record,
    onError: (message) => log(`A sample failed: ${message}`),
  });

  const loads: Record<string, unknown> = {};
  let family: Family | undefined;
  try {
    for (const phase of phases) {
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
      }
      const seconds = phase.seconds * args.timeScale;
      log(`Step ${phase.name}: ${String(Math.round(seconds))} s`);
      record({ kind: "phase", ...time(), name: phase.name, event: "start" });
      // A step whose load fails still ends and the steps after it still run: the memory samples
      // are the baseline, and an hour's run shouldn't be lost to one load report.
      let result: unknown;
      try {
        result = await runPhase(args, family, phase, seconds);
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
  } finally {
    await stopSampler();
    await new Promise((resolve) => samplesFile.end(resolve));
  }

  const figures = computeFigures(samples, args.timeScale);
  await writeFile(
    join(args.out, "figures.json"),
    `${JSON.stringify({ timeScale: args.timeScale, figures, loads }, null, 2)}\n`,
  );
  const { highWaterMark, ...rows } = figures;
  process.stdout.write(table(rows));
  process.stdout.write(
    `VmHWM at the end of steady ${mebibytes(highWaterMark.steady)} MiB, of stress ${mebibytes(highWaterMark.stress)} MiB\n`,
  );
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
