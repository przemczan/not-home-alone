import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  BUILD_UNIT,
  GIT_CHECK_UNIT,
  parseBuilt,
  parseBuildStatus,
  parseHead,
  type BuildStatus,
  type Built,
  type Head,
  type HelperPaths,
} from "@nothomealone/update-helper";
import type { Logger } from "../logger.ts";
import { anyUnitBusy, startUnit, type Systemctl } from "./systemctl.ts";

export interface GitSourceDependencies {
  readonly paths: HelperPaths;
  readonly systemctl: Systemctl;
  readonly logger: Logger;
}

/**
 * Git mode's side of the app (docs/installation/git-mode.md): it starts the git check and the
 * build, and reads back what they wrote in the build user's folder by the helper's own strict
 * rules. It passes the units nothing; what they fetch and build comes from config.env alone.
 */
export class GitSource {
  readonly #paths: HelperPaths;
  readonly #systemctl: Systemctl;
  readonly #logger: Logger;

  constructor(dependencies: GitSourceDependencies) {
    this.#paths = dependencies.paths;
    this.#systemctl = dependencies.systemctl;
    this.#logger = dependencies.logger;
  }

  /** The git check's head.json; null before the first check. Throws for one out of form. */
  async readHead(): Promise<Head | null> {
    const text = await readIfPresent(this.#paths.headFile);
    return text === null ? null : parseHead(text);
  }

  /** {@link readHead}, read at once, for the update timer's start. */
  readHeadSync(): Head | null {
    let text: string;
    try {
      text = readFileSync(this.#paths.headFile, "utf8");
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    return parseHead(text);
  }

  /** The last build's build-status.json; null before the first build. Throws for one out of form. */
  async readBuildStatus(): Promise<BuildStatus | null> {
    const text = await readIfPresent(this.#paths.buildStatusFile);
    return text === null ? null : parseBuildStatus(text);
  }

  /** The build's built.json; null while there is no whole build. Throws for one out of form. */
  async readBuilt(): Promise<Built | null> {
    const text = await readIfPresent(join(this.#paths.buildOutFolder, this.#paths.builtFileName));
    return text === null ? null : parseBuilt(text);
  }

  /** The built tarball's path, as built.json names it. */
  builtTarball(built: Built): string {
    return join(this.#paths.buildOutFolder, built.tarball);
  }

  /** Starts the git check, which fetches the configured branch and writes head.json. */
  async startGitCheck(): Promise<boolean> {
    return startUnit(this.#systemctl, GIT_CHECK_UNIT, this.#logger);
  }

  /** Starts the build of head.json's commit, which writes build-status.json and built.json. */
  async startBuild(): Promise<boolean> {
    return startUnit(this.#systemctl, BUILD_UNIT, this.#logger);
  }

  async gitCheckBusy(): Promise<boolean> {
    return anyUnitBusy(this.#systemctl, [GIT_CHECK_UNIT], this.#logger);
  }

  async buildBusy(): Promise<boolean> {
    return anyUnitBusy(this.#systemctl, [BUILD_UNIT], this.#logger);
  }
}

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
