// The server the sampler reads, from outside it: the release's service in a container, through
// `podman exec`, or a process on this machine, such as a built server or a real Pi's service.
import { execFile } from "node:child_process";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

export interface SampledServer {
  /** The server's memory as `Key: 123 kB` and `Key=value` lines, for parseMemoryOutput. */
  readonly readMemory: () => Promise<string>;
  /** Has Node write a diagnostic report, and answers its path once Node has created it. */
  readonly writeReport: () => Promise<string>;
  /** The report's text so far, which may be part-written. */
  readonly readReport: (path: string) => Promise<string>;
  readonly removeReport: (path: string) => Promise<void>;
}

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

/** Only shell tools run in the container besides the server, and in its own cgroup, not the service's. */
export function containerServer(container: string): SampledServer {
  const inContainer = async (script: string): Promise<string> => {
    const { stdout } = await run("podman", ["exec", container, "sh", "-c", script], {
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout;
  };
  return {
    readMemory: () => inContainer(MEMORY_SCRIPT),
    writeReport: async () => (await inContainer(REPORT_SCRIPT)).trim(),
    readReport: (path) => inContainer(`cat '${path}'`),
    removeReport: async (path) => {
      await inContainer(`rm -f '${path}'`);
    },
  };
}

const REPORT_CREATED_TRIES = 120;
const REPORT_CREATED_WAIT_MS = 500;

/**
 * A server process on this machine, started with `--report-on-signal --report-signal=SIGUSR2` and
 * `reportDirectory` as its report directory. It gives no service or container figures.
 */
export function processServer(pid: number, reportDirectory: string): SampledServer {
  const reports = async (): Promise<readonly string[]> =>
    (await readdir(reportDirectory))
      .filter((name) => /^report\..*\.json$/.test(name))
      .map((name) => join(reportDirectory, name));
  return {
    readMemory: async () =>
      `MainPID=${String(pid)}\n${await readFile(`/proc/${String(pid)}/status`, "utf8")}`,
    writeReport: async () => {
      // An older report must not be taken for the one this signal makes.
      for (const path of await reports()) await rm(path, { force: true });
      process.kill(pid, "SIGUSR2");
      for (let tries = 0; tries < REPORT_CREATED_TRIES; tries++) {
        const [path] = await reports();
        if (path !== undefined) return path;
        await sleep(REPORT_CREATED_WAIT_MS);
      }
      throw new Error("Node wrote no diagnostic report");
    },
    readReport: (path) => readFile(path, "utf8"),
    removeReport: (path) => rm(path, { force: true }),
  };
}
