// Puts a scripted family's load on an instance at any address, a container's or a real Pi's:
// seeds it through the public API on its first run, then runs the profile and prints the report.
//
//   node --conditions=@nothomealone/source tools/load/src/family-load.ts --base-url http://127.0.0.1:8470 --setup-link '<link>'
//   node --conditions=@nothomealone/source tools/load/src/family-load.ts --base-url http://127.0.0.1:8470 --profile stress --duration 10m
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ArgumentsError, LOAD_USAGE, parseLoadArguments, type ProfileName } from "./arguments.ts";
import { Connections } from "./connections.ts";
import { runLoad, type LoadRun } from "./load.ts";
import { ensureFamily } from "./seed.ts";

const defaultFamilyFile = fileURLToPath(new URL("../out/family.json", import.meta.url));

function log(line: string): void {
  process.stderr.write(`[${new Date().toISOString()}] ${line}\n`);
}

async function main(): Promise<void> {
  const args = parseLoadArguments(process.argv.slice(2), { familyFile: defaultFamilyFile });
  const family = await ensureFamily(
    {
      baseUrl: args.baseUrl,
      origin: args.origin,
      members: args.profile.members,
      lists: args.profile.lists,
      itemsPerList: args.profile.itemsPerList,
      setupLink: args.setupLink,
      familyFile: args.familyFile,
    },
    log,
  );
  const instance = { baseUrl: args.baseUrl, origin: args.origin, family, log };
  const load = {
    ...instance,
    profile: args.profile,
    durationSeconds: args.durationSeconds,
    idleSockets: args.idleSockets,
  };
  const result = args.connectEverything
    ? await runConnected(await Connections.connect(instance), args.profileName, load)
    : await runLoad(load);
  const report = `${JSON.stringify({ profileName: args.profileName, ...result }, null, 2)}\n`;
  process.stdout.write(report);
  if (args.reportFile !== undefined) {
    await mkdir(dirname(args.reportFile), { recursive: true });
    await writeFile(args.reportFile, report);
  }
}

async function runConnected(
  connections: Connections,
  profileName: ProfileName,
  load: LoadRun,
): Promise<object> {
  try {
    const [result, use] = await Promise.all([
      runLoad(load),
      connections.use(profileName, load.durationSeconds),
    ]);
    return { ...result, connections: { ...use, ...(await connections.report()) } };
  } finally {
    await connections.end();
  }
}

try {
  await main();
} catch (error) {
  if (error instanceof ArgumentsError) process.stderr.write(`${error.message}\n\n${LOAD_USAGE}\n`);
  else process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
