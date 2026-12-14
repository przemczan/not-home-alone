// The commands apply and recover run: systemctl, bash with an installer, and the nothomealone
// wrapper. Injected, so the tests record the exact order without a system to run them on.
import { spawn } from "node:child_process";

export interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
}

/** Runs argv (the program first) to its end; never throws for a command that fails. */
export type Runner = (argv: readonly string[]) => Promise<CommandResult>;

/** stdout is kept for a snapshot's path or systemctl's answer; more than this is not either. */
const MAX_STDOUT_BYTES = 64 * 1024;
/** What `bash` answers for a program it can't run. */
const NOT_RUN = 127;

/**
 * The real runner: no stdin, stdout captured and passed on, stderr passed on, both to the unit's
 * journal.
 */
export const systemRunner: Runner = (argv) =>
  new Promise((resolve) => {
    const [program, ...args] = argv;
    if (program === undefined) throw new Error("A command needs a program");
    const child = spawn(program, args, { stdio: ["ignore", "pipe", "inherit"] });
    const chunks: Buffer[] = [];
    let kept = 0;
    child.stdout.on("data", (chunk: Buffer) => {
      process.stdout.write(chunk);
      if (kept >= MAX_STDOUT_BYTES) return;
      chunks.push(chunk);
      kept += chunk.length;
    });
    child.on("error", (error) => {
      process.stderr.write(`${program} could not run: ${error.message}\n`);
      resolve({ exitCode: NOT_RUN, stdout: "" });
    });
    child.on("close", (code) => {
      resolve({ exitCode: code ?? NOT_RUN, stdout: Buffer.concat(chunks).toString("utf8") });
    });
  });
