// A fake system for apply and recover: it records every command and health check in order, with
// the journal's phase when each ran, and answers what the test set.
import type { ApplyDependencies } from "../apply.ts";
import type { HealthOutcome } from "../health.ts";
import { readJournal } from "../journal.ts";
import type { HelperPaths } from "../paths.ts";
import type { CommandResult } from "../runner.ts";

export const SNAPSHOT = "/var/lib/nothomealone/backups/pre-update-2026-12-13T10-00-00Z";

export class FakeSystem {
  readonly #paths: HelperPaths;
  /** Each command as one line, `health <version>` for a health check. */
  readonly commands: string[] = [];
  /** The journal's phase as each command ran, "none" without one. */
  readonly phases: string[] = [];
  readonly logged: string[] = [];
  readonly #failing = new Set<string>();
  #backupOutput = `Snapshot taken\n${SNAPSHOT}\n`;

  constructor(paths: HelperPaths) {
    this.#paths = paths;
  }

  /** The command (as its line) or `health <version>` fails from now on. */
  fail(line: string): this {
    this.#failing.add(line);
    return this;
  }

  backupPrints(output: string): this {
    this.#backupOutput = output;
    return this;
  }

  async #record(line: string): Promise<boolean> {
    this.commands.push(line);
    const journal = await readJournal(this.#paths).catch(() => null);
    this.phases.push(journal?.phase ?? "none");
    return !this.#failing.has(line);
  }

  dependencies(): ApplyDependencies {
    return {
      paths: this.#paths,
      now: () => new Date("2026-12-13T10:00:00.000Z"),
      runner: async (argv): Promise<CommandResult> => {
        const line = argv.join(" ");
        const ok = await this.#record(line);
        const stdout = line.endsWith("backup --pre-update") ? this.#backupOutput : "";
        return { exitCode: ok ? 0 : 1, stdout: ok ? stdout : "" };
      },
      healthCheck: async (version): Promise<HealthOutcome> =>
        (await this.#record(`health ${version}`))
          ? { healthy: true }
          : { healthy: false, detail: `${version} didn't answer` },
      log: (line) => this.logged.push(line),
    };
  }
}
