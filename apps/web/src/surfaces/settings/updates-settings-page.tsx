import {
  type GitUpdates,
  MAIN_BRANCH,
  problemTypes,
  type ReleaseCheckFailure,
  type UpdateRun,
  type UpdateRunReason,
  type UpdateRunState,
  type UpdateRunStep,
  type UpdatesOverview,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CopyField,
  DescriptionList,
  Disclosure,
  ProgressBar,
  Section,
  Select,
  Switch,
  type CopyFieldMessages,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import {
  UpdateRunLost,
  useChangeUpdateSettings,
  useCheckForUpdates,
  useInstallUpdate,
  useSwitchUpdateBranch,
  useUpdateRun,
  useUpdateSettings,
  useUpdates,
} from "../../api/updates.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";
import {
  composePull,
  composeUp,
  gitModeGuide,
  githubRepositoryOf,
  oneLiner,
  recover,
  stepIndex,
  UPDATE_STEP_COUNT,
  updateFromUiOn,
} from "./update-commands.ts";
import { SettingsLayout } from "./settings-layout.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";

/**
 * Settings › Updates (docs/installation/decisions/0014-updates-screen.md): the release running, the
 * latest release and the last run, and the one action that updates this install: Install update
 * through the helper service, or the commands to copy where Settings can't install.
 */
export function UpdatesSettingsPage() {
  return (
    <AdminGate>
      <UpdatesSettings />
    </AdminGate>
  );
}

function UpdatesSettings() {
  const { t } = useTranslation();
  const updates = useUpdates();
  return (
    <SettingsLayout current="updates" intro={t("settings.updates.intro")}>
      {updates.isSuccess ? (
        <Updates overview={updates.data} />
      ) : (
        <SettingsLoadState
          title={t("settings.updates.release.title")}
          query={updates}
          loadFailed={t("settings.updates.loadFailed")}
          rows={3}
        />
      )}
    </SettingsLayout>
  );
}

function Updates({ overview }: { readonly overview: UpdatesOverview }) {
  const { t } = useTranslation();
  const install = useInstallUpdate();
  const check = useCheckForUpdates();
  // Followed from Install update on, or from the page's load when a run is already going.
  const followed = useUpdateRun({
    polling: install.isSuccess || overview.run?.state === "running",
  });
  const run = followed.data?.updates?.run ?? overview.run;
  const restarting = followed.data?.unreachableSince != null;
  const finishedHere = followed.data !== undefined && !restarting && run?.state !== "running";
  const git = gitOf(overview);
  return (
    <>
      <Section
        title={t("settings.updates.release.title")}
        actions={<CheckNowButton overview={overview} check={check} />}
      >
        <Card>
          <div className="flex min-w-0 flex-col gap-4">
            {git === null ? (
              <Release overview={overview} run={run} />
            ) : (
              <GitBranch overview={overview} git={git} run={run} />
            )}
            <CheckNowStatus overview={overview} check={check} />
            {/* A branch has no betas: git mode installs its latest commit, whatever its version. */}
            {overview.check.enabled && git === null ? <IncludeBetas /> : null}
          </div>
        </Card>
      </Section>
      <Section title={t("settings.updates.update.title")}>
        <Card>
          <div className="flex min-w-0 flex-col gap-3">
            {followed.error === null ? null : (
              <Alert tone="danger">
                {followed.error instanceof UpdateRunLost
                  ? t("settings.updates.run.lost")
                  : t(commonErrorKey(followed.error))}
              </Alert>
            )}
            {run !== null && (run.state === "running" || restarting) ? (
              <RunProgress run={run} restarting={restarting} />
            ) : finishedHere && run !== null ? (
              <RunResult run={run} />
            ) : (
              <Action overview={overview} install={install} />
            )}
          </div>
        </Card>
      </Section>
    </>
  );
}

/** The branch updates come from in git mode; null for releases. */
function gitOf(overview: UpdatesOverview): GitUpdates | null {
  return overview.source === "git" ? overview.git : null;
}

/** The translation key of each check failure, under `settings.updates.checkFailure`. */
const checkFailureKeys = {
  network: "network",
  "bad-answer": "badAnswer",
  "rate-limited": "rateLimited",
} as const satisfies Record<ReleaseCheckFailure, string>;

function Release({
  overview,
  run,
}: {
  readonly overview: UpdatesOverview;
  readonly run: UpdateRun | null;
}) {
  const { t } = useTranslation();
  const formatMoment = useFormatMoment();
  const { check, latest } = overview;
  const { runningItems, lastUpdateItem } = useBuildItems(overview, run, overview.repository);
  return (
    <>
      <DescriptionList
        items={[
          ...runningItems,
          {
            label: t("settings.updates.release.latest"),
            value:
              latest === null ? (
                t("settings.updates.release.noneFound")
              ) : (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <VersionWithBeta version={latest.version} />
                  <a
                    href={latest.url}
                    target="_blank"
                    rel="noreferrer"
                    className="relative hit-area type-body-sm text-indicator underline hover:text-foreground"
                  >
                    {t("settings.updates.release.notesLink")}
                  </a>
                </span>
              ),
          },
          {
            label: t("settings.updates.release.lastCheck"),
            value:
              check.lastCheckedAt === null
                ? t("settings.updates.release.never")
                : formatMoment(check.lastCheckedAt),
          },
          ...(check.lastFailedAt === null
            ? []
            : [
                {
                  label: t("settings.updates.release.lastFailure"),
                  value: (
                    <span className="flex min-w-0 flex-col gap-1">
                      <span>{formatMoment(check.lastFailedAt)}</span>
                      {check.failure === null ? null : (
                        <span className="type-body-sm break-words text-muted-foreground">
                          {t(`settings.updates.checkFailure.${checkFailureKeys[check.failure]}`)}
                        </span>
                      )}
                    </span>
                  ),
                },
              ]),
          lastUpdateItem,
        ]}
      />
      {/* Below the list, where the notes have the card's whole width on a phone. */}
      {latest === null || latest.notes.trim() === "" ? null : (
        <Disclosure title={t("settings.updates.release.notes")}>
          {/* Plain text from GitHub, never rendered as HTML. */}
          <p className="m-0 break-words whitespace-pre-wrap">{latest.notes}</p>
        </Disclosure>
      )}
    </>
  );
}

/**
 * The rows of the build running and of the last run, the release's and git mode's alike; its
 * commit links to `repository`, the GitHub repository the build came from.
 */
function useBuildItems(
  overview: UpdatesOverview,
  run: UpdateRun | null,
  repository: string | null,
) {
  const { t } = useTranslation();
  const runningItems = [
    {
      label: t("settings.updates.release.running"),
      value: (
        <VersionWithBeta version={overview.running.version} branch={overview.running.branch} />
      ),
    },
    ...(overview.running.commit === null
      ? []
      : [
          {
            label: t("settings.updates.release.commit"),
            value: <CommitLink commit={overview.running.commit} repository={repository} />,
          },
        ]),
    ...(overview.running.branch === null
      ? []
      : [
          {
            label: t("settings.updates.release.branch"),
            value: <span className="break-all">{overview.running.branch}</span>,
          },
        ]),
  ];
  const lastUpdateItem = {
    label: t("settings.updates.release.lastUpdate"),
    value: run === null ? t("settings.updates.release.noUpdateYet") : <RunSummary run={run} />,
  };
  return { runningItems, lastUpdateItem };
}

/**
 * Git mode (docs/installation/git-mode.md): the branch this test instance follows, its latest commit
 * the last check found, and why the check or the last build warned.
 */
function GitBranch({
  overview,
  git,
  run,
}: {
  readonly overview: UpdatesOverview;
  readonly git: GitUpdates;
  readonly run: UpdateRun | null;
}) {
  const { t } = useTranslation();
  const formatMoment = useFormatMoment();
  const repository = githubRepositoryOf(git.repository);
  const { runningItems, lastUpdateItem } = useBuildItems(overview, run, repository);
  const guide = gitModeGuide(overview.repository);
  return (
    <>
      <p className="m-0 type-body break-words">
        <SourceLine branch={git.branch} repository={git.repository} />
      </p>
      {git.returnedToMain === null ? null : (
        <Alert tone="info">
          <span className="break-words">
            {t("settings.updates.git.returnedToMain", { branch: git.returnedToMain.branch })}
          </span>
        </Alert>
      )}
      <DescriptionList
        items={[
          ...runningItems,
          {
            label: t("settings.updates.git.latestCommit"),
            value:
              git.latestCommit === null ? (
                t("settings.updates.release.noneFound")
              ) : (
                <CommitLink commit={git.latestCommit} repository={repository} />
              ),
          },
          {
            label: t("settings.updates.release.lastCheck"),
            value:
              git.checkedAt === null
                ? t("settings.updates.release.never")
                : formatMoment(git.checkedAt),
          },
          lastUpdateItem,
        ]}
      />
      {git.failure === null ? null : (
        <Alert tone="danger">
          <span className="flex min-w-0 flex-col gap-2">
            <span className="break-words">
              {t("settings.updates.git.checkFailed", { failure: git.failure })}
            </span>
            {guide === null ? null : (
              <a
                href={guide}
                target="_blank"
                rel="noreferrer"
                className="relative hit-area type-body-sm text-indicator underline hover:text-foreground"
              >
                {t("settings.updates.git.setupLink")}
              </a>
            )}
          </span>
        </Alert>
      )}
      {git.buildWarning === null ? null : (
        <Alert tone="warning">
          <span className="break-words">
            {t("settings.updates.git.buildWarning", { warning: git.buildWarning })}
          </span>
        </Alert>
      )}
      <SwitchBranch git={git} />
    </>
  );
}

/**
 * Switches the branch updates build: a picker of the remote's branches it may switch to, and
 * Switch to main off main. Nothing installs: the new branch's latest commit is then Update's.
 */
function SwitchBranch({ git }: { readonly git: GitUpdates }) {
  const { t } = useTranslation();
  const switching = useSwitchUpdateBranch();
  const [chosen, setChosen] = useState("");
  const others = git.branches.filter((branch) => branch !== git.branch);
  // A branch picked before the overview changed (switched to, or gone) is no longer offered.
  const picked = others.includes(chosen) ? chosen : "";
  const target = switching.variables;
  const switchTo = (branch: string) => {
    switching.mutate(branch, {
      onSuccess: () => {
        setChosen("");
      },
    });
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {others.length === 0 ? null : (
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <Select
            label={t("settings.updates.git.switch.label")}
            placeholder={t("settings.updates.git.switch.placeholder")}
            options={others}
            value={picked}
            disabled={switching.isPending}
            onChange={setChosen}
            className="min-w-48 flex-1"
          />
          <Button
            variant="secondary"
            loading={switching.isPending && target !== MAIN_BRANCH}
            disabled={picked === "" || switching.isPending}
            onClick={() => {
              switchTo(picked);
            }}
          >
            {t("settings.updates.git.switch.button")}
          </Button>
        </div>
      )}
      {switching.isPending && target !== undefined ? (
        <p className="m-0 type-body-sm text-muted-foreground" aria-live="polite">
          {t("settings.updates.git.switch.running", { branch: target })}
        </p>
      ) : null}
      {switching.error === null || target === undefined ? null : (
        <Alert tone="danger">
          <span className="break-words">{switchErrorText(t, switching.error, target)}</span>
        </Alert>
      )}
      {git.branch === MAIN_BRANCH ? null : (
        <div>
          <Button
            variant="secondary"
            loading={switching.isPending && target === MAIN_BRANCH}
            disabled={switching.isPending}
            onClick={() => {
              switchTo(MAIN_BRANCH);
            }}
          >
            {t("settings.updates.git.switch.toMain")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Why the switch to `branch` was refused, in the page's language. */
function switchErrorText(t: TFunction, error: Error, branch: string): string {
  switch (problemTypeOf(error)) {
    case problemTypes.branchMigrationsMissing:
      return branch === MAIN_BRANCH
        ? t("settings.updates.git.switch.mainMigrationsMissing")
        : t("settings.updates.git.switch.migrationsMissing", { branch });
    case problemTypes.branchSwitchFailed:
      return error instanceof ApiProblem && error.problem.detail !== undefined
        ? t("settings.updates.git.switch.failedBecause", { detail: error.problem.detail })
        : t("settings.updates.git.switch.failed");
    case problemTypes.updateInProgress:
      return t("settings.updates.git.switch.inProgress");
    case problemTypes.updatesUnavailable:
      return t("settings.updates.git.switch.unavailable");
    case problemTypes.recentSignInRequired:
      return t("settings.updates.git.switch.confirmPassword");
    default:
      return t(commonErrorKey(error));
  }
}

/** Stands in for the branch in its sentence, which is then split around it to set it in bold. */
const BRANCH_MARK = "\u0001";

/** "Updates from <branch> of <repository>", the branch in bold. */
function SourceLine({
  branch,
  repository,
}: {
  readonly branch: string;
  readonly repository: string;
}) {
  const { t } = useTranslation();
  const parts = t("settings.updates.git.source", { branch: BRANCH_MARK, repository }).split(
    BRANCH_MARK,
  );
  return (
    <>
      {parts.flatMap((part, index) =>
        index === 0
          ? [part]
          : [
              <strong key={index} className="font-semibold break-all text-foreground">
                {branch}
              </strong>,
              part,
            ],
      )}
    </>
  );
}

/**
 * A version, marked Beta when it is a pre-release (`1.4.0-beta.1`), or Development build when it
 * was made from a branch.
 */
function VersionWithBeta({
  version,
  branch = null,
}: {
  readonly version: string;
  readonly branch?: string | null;
}) {
  const { t } = useTranslation();
  const badge =
    branch !== null
      ? t("settings.updates.devBuild.badge")
      : version.includes("-")
        ? t("settings.updates.betas.badge")
        : null;
  if (badge === null) return <span>{version}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>{version}</span>
      <Badge tone="neutral">{badge}</Badge>
    </span>
  );
}

/** A commit's short sha, a link to it on GitHub when the repository (`owner/name`) is known. */
function CommitLink({
  commit,
  repository,
}: {
  readonly commit: string;
  readonly repository: string | null;
}) {
  const short = <code className="font-mono">{commit.slice(0, 7)}</code>;
  if (repository === null) return <span title={commit}>{short}</span>;
  return (
    <a
      href={`https://github.com/${repository}/commit/${commit}`}
      target="_blank"
      rel="noreferrer"
      title={commit}
      className="relative hit-area text-indicator underline hover:text-foreground"
    >
      {short}
    </a>
  );
}

const stateTones = {
  running: "info",
  succeeded: "success",
  "rolled-back": "warning",
  failed: "danger",
  interrupted: "danger",
} as const satisfies Record<UpdateRunState, string>;

const stateKeys = {
  running: "running",
  succeeded: "succeeded",
  "rolled-back": "rolledBack",
  failed: "failed",
  interrupted: "interrupted",
} as const satisfies Record<UpdateRunState, string>;

function StateBadge({ state }: { readonly state: UpdateRunState }) {
  const { t } = useTranslation();
  return <Badge tone={stateTones[state]}>{t(`settings.updates.state.${stateKeys[state]}`)}</Badge>;
}

/** The translation key of each run reason, under `settings.updates.reason`. */
const reasonKeys = {
  "switched-off": "switchedOff",
  busy: "busy",
  interrupted: "interrupted",
  "bad-request": "badRequest",
  "download-missing": "downloadMissing",
  "build-failed": "buildFailed",
  "too-large": "tooLarge",
  "no-space": "noSpace",
  "no-pinned-keys": "noPinnedKeys",
  "bad-signature": "badSignature",
  "checksum-mismatch": "checksumMismatch",
  "not-newer": "notNewer",
  "same-commit": "sameCommit",
  "wrong-architecture": "wrongArchitecture",
  "unsafe-archive": "unsafeArchive",
  "migrations-missing": "migrationsMissing",
  "rollback-unsafe": "rollbackUnsafe",
  "backup-failed": "backupFailed",
  "install-failed": "installFailed",
  "start-failed": "startFailed",
  unhealthy: "unhealthy",
  "rollback-failed": "rollbackFailed",
} as const satisfies Record<UpdateRunReason, string>;

/** The run's versions, its Badge and why it ended as it did. */
function RunSummary({ run }: { readonly run: UpdateRun }) {
  const { t } = useTranslation();
  const formatMoment = useFormatMoment();
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex flex-wrap items-center gap-2">
        <span>
          {t("settings.updates.release.runVersions", {
            from: run.fromVersion,
            to: run.toVersion,
            moment: formatMoment(run.finishedAt ?? run.startedAt),
          })}
        </span>
        <StateBadge state={run.state} />
      </span>
      {run.reason === null ? null : (
        <span className="type-body-sm break-words text-muted-foreground">
          {t(`settings.updates.reason.${reasonKeys[run.reason]}`, {
            from: run.fromVersion,
            to: run.toVersion,
          })}
        </span>
      )}
    </span>
  );
}

function CheckNowButton({
  overview,
  check,
}: {
  readonly overview: UpdatesOverview;
  readonly check: ReturnType<typeof useCheckForUpdates>;
}) {
  const { t } = useTranslation();
  if (!overview.check.enabled) return null;
  return (
    <Button
      variant="secondary"
      disabled={check.isPending}
      onClick={() => {
        check.mutate();
      }}
    >
      {check.isPending ? t("settings.updates.check.running") : t("settings.updates.check.button")}
    </Button>
  );
}

function CheckNowStatus({
  overview,
  check,
}: {
  readonly overview: UpdatesOverview;
  readonly check: ReturnType<typeof useCheckForUpdates>;
}) {
  const { t } = useTranslation();
  if (!overview.check.enabled) {
    return (
      <p className="m-0 type-body-sm text-muted-foreground">{t("settings.updates.check.off")}</p>
    );
  }
  return check.error === null ? null : <CheckError error={check.error} />;
}

/** Whether betas count as releases; the server checks again once it is saved. */
function IncludeBetas() {
  const { t } = useTranslation();
  const settings = useUpdateSettings();
  const change = useChangeUpdateSettings();
  const error = change.error ?? settings.error;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Switch
        label={t("settings.updates.betas.label")}
        description={t("settings.updates.betas.hint")}
        checked={settings.data?.includeBetas ?? false}
        disabled={!settings.isSuccess || change.isPending}
        onChange={(includeBetas) => {
          change.mutate({ includeBetas });
        }}
      />
      {error === null ? null : <Alert tone="danger">{t(commonErrorKey(error))}</Alert>}
    </div>
  );
}

function CheckError({ error }: { readonly error: Error }) {
  const { t, i18n } = useTranslation();
  switch (problemTypeOf(error)) {
    case problemTypes.rateLimited: {
      const retryAt = error instanceof ApiProblem ? error.retryAt : undefined;
      if (retryAt === undefined) {
        return <Alert tone="warning">{t("settings.updates.check.rateLimitedSoon")}</Alert>;
      }
      // Rounded up to the next minute, so the time shown is never too early.
      const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(
        new Date(Math.ceil(retryAt / 60_000) * 60_000),
      );
      return <Alert tone="warning">{t("settings.updates.check.rateLimited", { time })}</Alert>;
    }
    case problemTypes.releaseCheckOff:
      return <Alert tone="info">{t("settings.updates.check.off")}</Alert>;
    default:
      return <Alert tone="danger">{t(commonErrorKey(error))}</Alert>;
  }
}

/** The words of the CopyFields holding commands, in the page's language. */
function useCommandMessages(): CopyFieldMessages {
  const { t } = useTranslation();
  return {
    copy: () => t("settings.updates.copyCommand"),
    copied: t("settings.updates.copied"),
    failed: () => t("settings.updates.copyFailed"),
  };
}

/** What this install can do about the latest release, by its install method and availability. */
function Action({
  overview,
  install,
}: {
  readonly overview: UpdatesOverview;
  readonly install: ReturnType<typeof useInstallUpdate>;
}) {
  const { t } = useTranslation();
  const { latest, newer, older, running } = overview;
  const git = gitOf(overview);
  const developmentBuild = running.branch !== null;
  // A development build is offered no releases, so its notice stands in for the up-to-date text;
  // in git mode the branch's latest commit does.
  const upToDate =
    git !== null ? (
      git.latestCommit === null ? (
        <p className="m-0 type-body-sm text-muted-foreground">
          {t("settings.updates.git.noCommit")}
        </p>
      ) : newer ? null : (
        <p className="m-0 type-body">{t("settings.updates.git.upToDate")}</p>
      )
    ) : developmentBuild ? (
      <p className="m-0 type-body-sm text-muted-foreground">
        {t("settings.updates.devBuild.notice")}
      </p>
    ) : latest !== null && older ? (
      <p className="m-0 type-body">
        {t(
          running.version.includes("-")
            ? "settings.updates.olderLatestBeta"
            : "settings.updates.olderLatest",
          { running: running.version, latest: latest.version },
        )}
      </p>
    ) : latest !== null && !newer ? (
      <p className="m-0 type-body">{t("settings.updates.upToDate")}</p>
    ) : null;
  if (overview.installMethod === "container") {
    return (
      <>
        {upToDate}
        <ContainerUpdate overview={overview} />
      </>
    );
  }
  if (overview.run?.state === "interrupted") return <Interrupted />;
  if (overview.availability === "switched-off") {
    return (
      <>
        {upToDate}
        <SwitchedOff overview={overview} />
      </>
    );
  }
  if (overview.availability !== "available") {
    return (
      <>
        {upToDate}
        {developmentBuild ? null : (
          <p className="m-0 type-body-sm text-muted-foreground">
            {overview.availability === "checks-off"
              ? t("settings.updates.checksOff")
              : t("settings.updates.unsupported")}
          </p>
        )}
      </>
    );
  }
  if (git !== null) {
    if (git.latestCommit !== null && git.latestVersion !== null && newer) {
      return <InstallUpdate version={git.latestVersion} install={install} git />;
    }
    return upToDate;
  }
  if (latest !== null && newer) return <InstallUpdate version={latest.version} install={install} />;
  return (
    upToDate ?? (
      <p className="m-0 type-body-sm text-muted-foreground">{t("settings.updates.noRelease")}</p>
    )
  );
}

function ContainerUpdate({ overview }: { readonly overview: UpdatesOverview }) {
  const { t } = useTranslation();
  const messages = useCommandMessages();
  return (
    <Alert tone="info" title={t("settings.updates.container.title")}>
      <span className="flex min-w-0 flex-col gap-3">
        <span>{t("settings.updates.container.body")}</span>
        {overview.newer && !overview.sameTrack ? (
          <span>
            {t("settings.updates.container.newMajor", { version: overview.latest?.version })}
          </span>
        ) : null}
        <CopyField
          label={t("settings.updates.container.pull")}
          value={composePull}
          messages={messages}
        />
        <CopyField
          label={t("settings.updates.container.up")}
          value={composeUp}
          messages={messages}
        />
      </span>
    </Alert>
  );
}

function SwitchedOff({ overview }: { readonly overview: UpdatesOverview }) {
  const { t } = useTranslation();
  const messages = useCommandMessages();
  const { repository } = overview;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="m-0 type-body-sm text-muted-foreground">
        {t("settings.updates.switchedOff.body")}
      </p>
      <CopyField
        label={t("settings.updates.switchedOff.switchOn")}
        value={updateFromUiOn}
        messages={messages}
      />
      {repository === null ? null : (
        <CopyField
          label={t("settings.updates.switchedOff.oneLiner")}
          value={oneLiner(repository)}
          messages={messages}
        />
      )}
    </div>
  );
}

function Interrupted() {
  const { t } = useTranslation();
  const messages = useCommandMessages();
  return (
    <Alert tone="danger" title={t("settings.updates.interrupted.title")}>
      <span className="flex min-w-0 flex-col gap-3">
        <span>{t("settings.updates.interrupted.body")}</span>
        <CopyField
          label={t("settings.updates.interrupted.command")}
          value={recover}
          messages={messages}
        />
      </span>
    </Alert>
  );
}

/** The translation key of each install problem, under `settings.updates.install`. */
const installErrorKeys: Readonly<Record<string, string>> = {
  [problemTypes.updateInProgress]: "inProgress",
  [problemTypes.updateNotNewer]: "notNewer",
  [problemTypes.updateNotLatest]: "notLatest",
  [problemTypes.updateSameCommit]: "sameCommit",
  [problemTypes.updatesUnavailable]: "unavailable",
  [problemTypes.recentSignInRequired]: "confirmPassword",
};

/** Install update of the latest release, or in git mode Update to the branch's latest commit. */
function InstallUpdate({
  version,
  install,
  git = false,
}: {
  readonly version: string;
  readonly install: ReturnType<typeof useInstallUpdate>;
  readonly git?: boolean;
}) {
  const { t } = useTranslation();
  const error = install.error;
  const problemType = problemTypeOf(error);
  const errorKey =
    git && problemType === problemTypes.updateNotLatest
      ? "notLatestCommit"
      : installErrorKeys[problemType ?? ""];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="m-0 type-body">
        {git
          ? t("settings.updates.git.newCommit", { version })
          : t("settings.updates.install.newer", { version })}
      </p>
      {error === null ? null : (
        <Alert tone="danger">
          {errorKey === undefined
            ? t(commonErrorKey(error))
            : t(`settings.updates.install.${errorKey}`)}
        </Alert>
      )}
      <div>
        <Button
          disabled={install.isPending}
          onClick={() => {
            install.mutate(version);
          }}
        >
          {install.isPending
            ? t("settings.updates.install.starting")
            : git
              ? t("settings.updates.git.button")
              : t("settings.updates.install.button")}
        </Button>
      </div>
    </div>
  );
}

/** The translation key of each step, under `settings.updates.step`. */
const stepKeys = {
  downloading: "downloading",
  building: "building",
  checking: "checking",
  "backing-up": "backingUp",
  installing: "installing",
  restarting: "restarting",
  "rolling-back": "rollingBack",
} as const satisfies Record<UpdateRunStep, string>;

function RunProgress({
  run,
  restarting,
}: {
  readonly run: UpdateRun;
  readonly restarting: boolean;
}) {
  const { t } = useTranslation();
  // While the server is away it restarts: into the new release, or back into the one before.
  const step: UpdateRunStep = restarting && run.step !== "rolling-back" ? "restarting" : run.step;
  const index = stepIndex(step);
  const label =
    index === null
      ? t("settings.updates.step.rollingBack")
      : t("settings.updates.run.stepOf", {
          index,
          count: UPDATE_STEP_COUNT,
          step: t(`settings.updates.step.${stepKeys[step]}`),
        });
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="m-0 type-label text-foreground">
        {t("settings.updates.run.installing", { version: run.toVersion })}
      </p>
      <ProgressBar
        label={label}
        value={index ?? undefined}
        max={UPDATE_STEP_COUNT}
        tone={index === null ? "warning" : "accent"}
      />
      <p className="m-0 type-body-sm text-muted-foreground" aria-live="polite">
        {label}
      </p>
      {index === null ? (
        <p className="m-0 type-body-sm text-warning">{t("settings.updates.run.rollingBack")}</p>
      ) : null}
      {step === "restarting" ? (
        <p className="m-0 type-body-sm text-muted-foreground">
          {t("settings.updates.run.restarting")}
        </p>
      ) : null}
    </div>
  );
}

function RunResult({ run }: { readonly run: UpdateRun }) {
  const { t } = useTranslation();
  if (run.state === "interrupted") return <Interrupted />;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <span className="flex flex-wrap items-center gap-2 type-body">
        <StateBadge state={run.state} />
        {t(`settings.updates.result.${stateKeys[run.state]}`, { version: run.toVersion })}
      </span>
      {run.reason === null ? null : (
        <p className="m-0 type-body-sm break-words text-muted-foreground">
          {t(`settings.updates.reason.${reasonKeys[run.reason]}`, {
            from: run.fromVersion,
            to: run.toVersion,
          })}
        </p>
      )}
      <div>
        <Button
          variant="secondary"
          onClick={() => {
            window.location.reload();
          }}
        >
          {t("settings.updates.reload")}
        </Button>
      </div>
    </div>
  );
}
