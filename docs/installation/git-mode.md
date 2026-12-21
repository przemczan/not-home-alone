# Git mode: a test instance that follows a branch

A test instance can be locked to one branch of one repository. It builds the
head of that branch on the server and installs it, instead of installing signed
releases. It is for trying a change on a real server before it is released, and
never for family data you care about.

([0027](decisions/0027-git-mode-test-instances.md))

## What it is for

- A maintainer or tester runs a separate instance that follows a branch, such
  as `main` or a feature branch, and updates it with one command.
- Nothing is signed: whoever can push to the branch decides what runs. Read
  [the trust boundary](#the-trust-boundary) before you use it.
- It is chosen at the first install and is not offered by any screen or API.

## Installing

Run the tarball's installer with two options, on a first install only:

```sh
sudo bash installer/install.sh --update-from-git <URL> --branch <NAME>
```

- **URL:** `https://…`, `ssh://…` or `git@host:owner/repo(.git)`.
- **Branch:** a safe ref name: no `..`, no leading `-`, 255 characters at most.
- **An upgrade** of an install that exists warns and ignores both options. The
  mode is never switched by an upgrade.

The installer writes three lines into `/etc/nothomealone/config.env`:

```sh
NOTHOMEALONE_UPDATE_SOURCE=git
NOTHOMEALONE_UPDATE_REPOSITORY=<URL>
NOTHOMEALONE_UPDATE_BRANCH=<NAME>
```

A release install has the same three lines as comments.

### Memory and disk

A build needs more than the app does. The preflight checks:

- **Memory plus swap:** it **refuses** under 2 GiB, even with `--yes`, and
  warns under 4 GiB.
- **Disk:** it refuses with under 4 GiB free in `/var/lib`.

### A private repository

After the first start the installer runs the check once and prints its result,
and how to give the build user a read-only deploy key:

```sh
sudo -u nothomealone-build ssh-keygen -t ed25519 -N '' -f /var/lib/nothomealone-build/.ssh/id_ed25519
```

Add the `.pub` file as a **read-only** deploy key on the repository, then
accept the host key once:

```sh
sudo -u nothomealone-build ssh -T git@github.com
```

## What runs

The installer installs git (apt or dnf) and a system user,
`nothomealone-build`, whose home and state folder is
`/var/lib/nothomealone-build`. Two plain systemd units run as that user, with
heavy hardening: no new privileges, no capabilities, `ProtectSystem=strict`,
`ProtectHome`, private tmp and devices, `/var/lib/nothomealone` and the
credentials made inaccessible, `Nice=19`, idle IO, `CPUWeight=20` and
`OOMScoreAdjust=800`, so that when memory runs out the OOM killer picks the
build, not the app. Both are in the installer's `systemd-analyze security`
gate.

### The check

`nothomealone-update-git-check.service` (the helper's `main.js git-check`):

- The first time, `git clone --no-checkout --single-branch
  --no-recurse-submodules`, with hooks off. Then it fetches only the
  configured branch (`git -c core.hooksPath=/dev/null fetch
  --no-recurse-submodules --prune origin +refs/heads/<branch>`).
- **It runs no repository code.** It works out the version from git tags and
  commit messages with the helper's own code: `<next X.Y.Z>-dev+<sha7>`, the
  rule of `scripts/release/app-versions.ts --dev`
  ([development builds](updates-and-backups.md#development-builds)).
- It writes `head.json`: commit, branch, version, `checkedAt` and `failure`.

### The build

`nothomealone-update-build.service` (`main.js build`) builds exactly the commit
in `head.json`, in a clean worktree. It is the only place the branch's code
runs.

- It downloads the Node the branch pins in `scripts/release/pins.json`,
  checking its sha256, then runs `corepack pnpm install --frozen-lockfile` and
  `node --conditions=@nothomealone/source scripts/release/build-tarball.ts
  --arch <arch> --version <dev> --commit --branch --ffmpeg-from
  /opt/nothomealone/current/ffmpeg --out …/out`.
- **ffmpeg** is reused from the installed release. When the branch's ffmpeg
  recipe or pins hash differs from the installed release's (a release ships
  its own as `FFMPEG_RECIPE`), the build warns in its log and in
  `build-status.json`.
- `NODE_OPTIONS=--max-old-space-size=1536`; `TimeoutStartSec=90min`.
- It writes `built.json` (commit, branch, version, tarball, sha256) and
  `build-status.json` (phase, the last 2000 characters of the log, warnings).

### Verify

Verify is the same unit as for a release, and in git mode it reads the mode
from `config.env` only, never from the request, which keeps its
exactly-these-keys shape. It takes the tarball only from the build user's `out`
folder, with the same pinned-read rules as for downloads (owned by
`nothomealone-build`, the folder not writable by the service user, a regular
file with one link, within the size cap). It copies the tarball and checks:

- the copy's sha256 against `built.json`;
- `VERSION` against the request's and `built.json`'s;
- `COMMIT`, a full 40-hex sha, against `built.json`'s, and `BRANCH` against
  `config.env`'s;
- the architecture.

Instead of "not newer" it refuses a build of the commit that runs now, as
`same-commit`. Apply and rollback are unchanged. In release mode verify still
refuses anything unsigned, whatever the app writes.

### polkit and the switch

`50-nothomealone-update.rules` lets the service user `start` verify and the two
new units, nothing more. `sudo nothomealone update-from-ui off` removes the
rule, so the new units too, and the helper rechecks the switch in both units as
it does for verify. With updates from Settings off, git mode doesn't build at
all, from the shell either; turn it on to update.

## Updating

`sudo nothomealone update` in git mode:

1. starts the check unit, then the build unit;
2. runs the migration check on the build
   ([migration guard](updates-and-backups.md#migration-guard));
3. writes the request as the service user and starts verify, as Settings will,
   waits for the result and prints it.

`--version` is refused. It never builds as root.

## Updating from Settings

An admin updates a git-mode instance from **Settings › Updates**, on the web and
in the Android app. The app reads the mode from `config.env` and never asks
GitHub's release API in git mode.

### What the screen shows

- "Updates from `<branch>` of `<repository>`".
- The branch's latest commit: the short sha, linked when the repository is on
  GitHub.
- Its version, `<next X.Y.Z>-dev+<sha7>`, and when it was checked.
- "A new commit is available" when the latest commit is not the one running.

### Checking

The update timer (every 6 hours ± 30 minutes) and **Check now** start
`nothomealone-update-git-check.service` instead of asking GitHub. Check now
waits up to about 2 minutes for the unit to write `head.json`.
`UPDATE_CHECK=false` still turns the timer and Check now off.

### Updating

**Update** asks for the same recent sign-in as a release. It starts
`nothomealone-update-build.service`. The app passes no version, commit or
argument to any unit; it only chooses when they start.

1. **Building** ("Building on the server"): the app reads `build-status.json`
   until the build is built or failed. A restart of the server during this step
   fails the run with the reason `interrupted`; nothing has changed.
2. The app checks that `built.json` names the commit, and the version, that it
   asked for in `head.json`.
3. It runs the [migration guard](updates-and-backups.md#migration-guard) on the
   built tarball, the same as for a downloaded release: the new build must know
   every migration the database has applied, else the run fails as
   `migrations-missing`.
4. It writes the usual request and starts [verify](#verify). Backup, apply and
   rollback are as for a release
   ([updates and backups](updates-and-backups.md#updating-from-settings)).

The request must name the version of `head.json`'s latest commit; if a newer
commit has been found since, it is refused as not the latest. A request for the
commit that runs now is refused as `same-commit`.

If the build warns, for example because the ffmpeg recipe differs from the
installed release's, Settings shows the warning.

Switching to another branch from Settings comes in a later change.

### If something fails

- **The check fails.** Settings shows the check's message, with a link to this
  page. The usual cause is that the build user can't reach the repository: a
  private repository needs a read-only deploy key and the host key accepted once
  ([a private repository](#a-private-repository)). Fix it, then run Check now.
- **The build fails.** The run ends as `build-failed`. That is a build that
  failed, ended without a status, didn't start, or built another commit than the
  one asked for. The last lines of the build's log go to the server's log:
  `journalctl -u nothomealone`, and the whole log is in
  `journalctl -u nothomealone-update-build`. Nothing has changed. A
  low-memory server is a likely cause ([memory and disk](#memory-and-disk)).

## Changing the mode later

Only root can: edit the three lines in `/etc/nothomealone/config.env`, then,
for example, `sudo systemctl start nothomealone-update-git-check.service`.
Nothing in the UI or the API changes it.

Going back to releases: in release mode a build must be newer than the running
version, and a development build `X.Y.Z-dev+sha` sorts before `X.Y.Z`, so the
release `X.Y.Z` or any later one installs over it. Its migrations must still
pass the [migration guard](updates-and-backups.md#migration-guard).

## The trust boundary

Today a compromised app can at most ask for a newer release signed with the
keys the release pins. In git mode, **a compromised app can at most build and
install the head of the configured branch**. Push access to that branch
amounts to root on the instance.

The app never builds and never hands root a tarball. It passes no version,
commit or argument; it only controls when the check or the build starts. Use
git mode only for test instances, never for family data you care about.

## If building is too slow

The fallback, noted and not built: a CI build of the branch without a release,
a workflow artifact the instance downloads and verify checks.

Build time on a small server is not measured yet; it is to be measured on a
low-memory server before the mode is recommended there.
