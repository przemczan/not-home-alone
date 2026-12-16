/**
 * Runs the Gradle wrapper of apps/mobile with the given arguments and the noise left out of its
 * output (docs/mobile-app/decisions/0001-kmp-project-layout.md). It first finds a JDK to start
 * Gradle's launcher with: Gradle itself provisions the JDK 21 the build uses.
 *
 * Usage: node apps/mobile/scripts/gradle.ts <gradle arguments>
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

export const MINIMUM_JAVA_MAJOR = 17;
export const NO_JDK_MESSAGE =
  "apps/mobile needs JDK 21 (Temurin) to build: set JAVA_HOME or put java on PATH. See apps/mobile/README.md.";

const JVM_DIRECTORY = "/usr/lib/jvm";
const NOISE = /^> Task .+ (UP-TO-DATE|NO-SOURCE|FROM-CACHE|SKIPPED)$/;

export interface JdkProbes {
  /** Whether a file exists. */
  readonly exists: (file: string) => boolean;
  /** The names in a folder; empty when it is missing. */
  readonly list: (directory: string) => string[];
  /** The major version of a java executable, null when it can't be run or read. */
  readonly majorVersion: (java: string) => number | null;
  /** The path of `java` on PATH, null when there is none. */
  readonly onPath: () => string | null;
}

export interface Jdk {
  readonly home: string | null;
  readonly java: string;
  readonly major: number;
}

/** The major version in `java -version`'s output: 17 from "17.0.9", 8 from "1.8.0_392". */
export function parseJavaMajor(output: string): number | null {
  const version = /version "(\d+)(?:\.(\d+))?/.exec(output);
  if (version === null) return null;
  const major = Number(version[1]);
  return major === 1 && version[2] !== undefined ? Number(version[2]) : major;
}

function candidates(
  env: NodeJS.ProcessEnv,
  probes: JdkProbes,
): { home: string | null; java: string }[] {
  const list: { home: string | null; java: string }[] = [];
  const javaHome = env["JAVA_HOME"];
  if (javaHome !== undefined && javaHome !== "" && probes.exists(path.join(javaHome, "bin/java"))) {
    list.push({ home: javaHome, java: path.join(javaHome, "bin/java") });
  }
  const onPath = probes.onPath();
  if (onPath !== null) list.push({ home: null, java: onPath });
  const newestFirst = probes
    .list(JVM_DIRECTORY)
    .toSorted((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const name of newestFirst) {
    const home = path.join(JVM_DIRECTORY, name);
    if (probes.exists(path.join(home, "bin/java")))
      list.push({ home, java: path.join(home, "bin/java") });
  }
  return list;
}

/** The first JDK of JAVA_HOME, PATH and the /usr/lib/jvm folders, newest first, that runs and is 17 or newer. */
export function findJdk(env: NodeJS.ProcessEnv, probes: JdkProbes): Jdk | null {
  for (const candidate of candidates(env, probes)) {
    const major = probes.majorVersion(candidate.java);
    if (major !== null && major >= MINIMUM_JAVA_MAJOR) return { ...candidate, major };
  }
  return null;
}

/** Whether a Gradle output line is kept: the up-to-date task lines and blank lines are not. */
export function keepLine(line: string): boolean {
  return line.trim() !== "" && !NOISE.test(line.trimEnd());
}

const realProbes: JdkProbes = {
  exists: existsSync,
  list: (directory) => {
    try {
      return readdirSync(directory);
    } catch {
      return [];
    }
  },
  majorVersion: (java) => {
    // `java -version` writes to stderr, and exits 0.
    const result = spawnSync(java, ["-version"], { encoding: "utf8" });
    if (result.error !== undefined || result.status !== 0) return null;
    return parseJavaMajor(result.stderr);
  },
  onPath: () => {
    for (const directory of (process.env["PATH"] ?? "").split(path.delimiter)) {
      if (directory !== "" && existsSync(path.join(directory, "java")))
        return path.join(directory, "java");
    }
    return null;
  },
};

function main(): void {
  const jdk = findJdk(process.env, realProbes);
  if (jdk === null) {
    console.error(NO_JDK_MESSAGE);
    process.exitCode = 1;
    return;
  }
  const mobile = path.resolve(import.meta.dirname, "..");
  const env = jdk.home === null ? process.env : { ...process.env, JAVA_HOME: jdk.home };
  const child = spawn(path.join(mobile, "gradlew"), ["--console=plain", ...process.argv.slice(2)], {
    cwd: mobile,
    env,
    stdio: ["inherit", "pipe", "pipe"],
  });
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on("line", (line) => {
      if (keepLine(line)) console.log(line);
    });
  }
  child.on("error", (error) => {
    console.error(`Could not start Gradle: ${error.message}`);
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    process.exitCode = code ?? 1;
  });
}

if (import.meta.main) {
  main();
}
