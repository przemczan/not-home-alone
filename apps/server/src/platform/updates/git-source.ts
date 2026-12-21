import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chmod, chown, mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  BUILD_UNIT,
  BUILD_USER,
  formatSwitchRequest,
  GIT_CHECK_UNIT,
  parseBranchSwitch,
  parseBuilt,
  parseBuildStatus,
  parseHead,
  parseSelectedBranch,
  SWITCH_UNIT,
  type BranchSwitch,
  type BuildStatus,
  type Built,
  type Head,
  type HelperPaths,
  type SwitchRequest,
} from "@nothomealone/update-helper";
import type { Logger } from "../logger.ts";
import { anyUnitBusy, startUnit, type Systemctl } from "./systemctl.ts";

export interface GitSourceDependencies {
  readonly paths: HelperPaths;
  readonly systemctl: Systemctl;
  readonly logger: Logger;
  /** config.env's starting branch, which the instance is on until selected-branch is written. */
  readonly startingBranch: string;
  /**
   * The id of the build user's group, which the switch request's folder and file are given so the
   * switch unit reads them; /etc/group's by default.
   */
  readonly buildGroupId?: () => Promise<number>;
}

/**
 * Git mode's side of the app (docs/installation/git-mode.md): it starts the git check, the build
 * and the switch, and reads back what they wrote in the build user's folder by the helper's own
 * strict rules. It passes the units nothing but the switch request, which the switch unit checks.
 */
export class GitSource {
  readonly #paths: HelperPaths;
  readonly #systemctl: Systemctl;
  readonly #logger: Logger;
  readonly #startingBranch: string;
  readonly #buildGroupId: () => Promise<number>;

  constructor(dependencies: GitSourceDependencies) {
    this.#paths = dependencies.paths;
    this.#systemctl = dependencies.systemctl;
    this.#logger = dependencies.logger;
    this.#startingBranch = dependencies.startingBranch;
    this.#buildGroupId = dependencies.buildGroupId ?? buildGroupIdOfEtcGroup;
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

  /**
   * The branch the instance is on: the build user's selected-branch, or config.env's starting
   * branch before the first check wrote it. One out of form is logged and read as the starting one.
   */
  async readSelectedBranch(): Promise<string> {
    let text: string | null;
    try {
      text = await readIfPresent(this.#paths.selectedBranchFile);
    } catch (error) {
      this.#logger.warn({ err: error }, "The selected branch can't be read");
      return this.#startingBranch;
    }
    if (text === null) return this.#startingBranch;
    const branch = parseSelectedBranch(text);
    if (branch === null) this.#logger.warn("The selected branch file names no branch");
    return branch ?? this.#startingBranch;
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

  /** The switch unit's switch.json; null before the first switch. Throws for one out of form. */
  async readSwitch(): Promise<BranchSwitch | null> {
    const text = await readIfPresent(this.#paths.branchSwitchFile);
    return text === null ? null : parseBranchSwitch(text);
  }

  /** The built tarball's path, as built.json names it. */
  builtTarball(built: Built): string {
    return join(this.#paths.buildOutFolder, built.tarball);
  }

  /** Starts the git check, which fetches the selected branch and writes head.json. */
  async startGitCheck(): Promise<boolean> {
    return startUnit(this.#systemctl, GIT_CHECK_UNIT, this.#logger);
  }

  /** Starts the build of head.json's commit, which writes build-status.json and built.json. */
  async startBuild(): Promise<boolean> {
    return startUnit(this.#systemctl, BUILD_UNIT, this.#logger);
  }

  /** Starts the switch unit, which does what the switch request asks and writes switch.json. */
  async startSwitch(): Promise<boolean> {
    return startUnit(this.#systemctl, SWITCH_UNIT, this.#logger);
  }

  async gitCheckBusy(): Promise<boolean> {
    return anyUnitBusy(this.#systemctl, [GIT_CHECK_UNIT], this.#logger);
  }

  async buildBusy(): Promise<boolean> {
    return anyUnitBusy(this.#systemctl, [BUILD_UNIT], this.#logger);
  }

  async switchBusy(): Promise<boolean> {
    return anyUnitBusy(this.#systemctl, [SWITCH_UNIT], this.#logger);
  }

  /**
   * The switch request, as the switch unit reads it by the pinned-read rules: the service user's
   * folder of mode 0750 and file of mode 0640 with one link, both of the build user's group, so the
   * unit reads it through that group. Written whole then renamed in, so it is never read half.
   */
  async writeSwitchRequest(request: SwitchRequest): Promise<void> {
    const folder = this.#paths.branchSwitchRequestFolder;
    const gid = await this.#buildGroupId();
    await mkdir(folder, { recursive: true, mode: 0o750 });
    // -1 keeps the owner: the service user, who made it.
    await chown(folder, -1, gid);
    await chmod(folder, 0o750);
    const temporary = join(folder, `.${this.#paths.branchSwitchRequestFileName}.${randomUUID()}`);
    try {
      const handle = await open(temporary, "wx", 0o640);
      try {
        await handle.chown(-1, gid);
        await handle.chmod(0o640);
        await handle.writeFile(formatSwitchRequest(request));
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, join(folder, this.#paths.branchSwitchRequestFileName));
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  /** Removes the switch request once the switch unit is done with it. */
  async removeSwitchRequest(): Promise<void> {
    await rm(join(this.#paths.branchSwitchRequestFolder, this.#paths.branchSwitchRequestFileName), {
      force: true,
    });
  }
}

/** The build user's group's id, as /etc/group names it. */
async function buildGroupIdOfEtcGroup(): Promise<number> {
  const text = await readFile("/etc/group", "utf8");
  for (const line of text.split("\n")) {
    const [name, , gid] = line.split(":");
    if (name === BUILD_USER && gid !== undefined && /^\d+$/.test(gid)) return Number(gid);
  }
  throw new Error(`/etc/group has no group ${BUILD_USER}`);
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
