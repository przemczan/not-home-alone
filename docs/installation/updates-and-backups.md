# Updates and backups

The helper service, the one root action, updates from Settings with rollback.
Backups of the database and files run daily, with an optional copy off the
server. Then the Settings screens, the alerts to admins and restore.

## The helper service

([0005](decisions/0005-helper-service.md))

- **One job:** updating from Settings. No mount, folder or backup helper.
- **On by default;** `sudo nothomealone update-from-ui off` removes its
  polkit rule, `on` puts it back. The helper rechecks the switch itself.
- **Not in the container,** which updates by pulling the image
  ([0002](decisions/0002-install-methods.md)).

### Privilege boundary

- The app, as the service user, writes a request file, mode 0600, under
  `/run/nothomealone/`, then starts `nothomealone-update.service`. The polkit
  rule lets the service user start that one unit and nothing else; no rule
  names the apply unit.
- **Verify** runs as root with `CAP_DAC_READ_SEARCH` only,
  `ProtectSystem=strict` and no network. It reads the request through a
  pinned folder (`O_NOFOLLOW`, owner, mode and size checked), copies the
  downloaded files into its own work folder, and reads only the copies.
- **Apply** runs as root with write access to the install's paths only, and
  localhost only.
- A compromised app can at most ask for a newer release signed with keys the
  installed release pins ([0013](decisions/0013-release-signing.md)).
- **Git mode** ([git mode](git-mode.md), [0027](decisions/0027-git-mode-test-instances.md)),
  a test instance that builds a branch of one repository: the polkit rule
  also lets the service user start `nothomealone-update-git-check.service`,
  `nothomealone-update-build.service` and `nothomealone-update-switch.service`,
  which run as `nothomealone-build` with no access to the data or the
  credentials. There **anyone who can push a branch to this repository can run
  code as root on this instance**; `NOTHOMEALONE_UPDATE_BRANCHES` narrows that
  to the branches it matches, and `main` is always allowed. The app never
  builds, never writes `selected-branch` and never hands root a tarball; it
  names a branch only in a switch request the switch unit doesn't trust.
  Verify reads the mode and the repository from `config.env`, not from the
  request, and checks the build's branch against `selected-branch` and the
  glob. `update-from-ui off` removes the rule for the git units too
  ([switching branches](git-mode.md#switching-branches)).
- The install fails if `systemd-analyze security` scores a helper unit above
  its limit.

## Updating from Settings

1. The app checks for a new release and shows it in Settings. On an admin's
   request it downloads the tarball, `SHA256SUMS` and its signature into
   `/var/lib/nothomealone/updates/`.
2. **Verify:** signature against the installed release's keys, checksum,
   version (newer only) and architecture; unpacks with a reader that refuses
   links out, devices and setuid bits; starts apply.
3. **Apply:** stops the service, takes a `pre-update` backup of the
   database **and the files** with the installed release
   ([0006](decisions/0006-update-rollback-with-files.md)), runs the new
   installer with `--apply-update` and starts the service, which migrates at
   start; apply checks it stays up and its health endpoint answers.
4. **Rollback** on any failure: stop, rerun the previous release's
   installer, then, if the new release had started, restore the database
   and the files from the pre-update backup; start. If that fails too, the
   service is left stopped.
5. The result goes to a status file the app reads.
   `sudo nothomealone update-recover` starts the previous release again, or
   rolls back to it, after an interruption.

### As built

- **Code:** `packages/update-helper`, Node built-ins only, installed into
  `/usr/lib/nothomealone/helper/` and run by the installed release's Node
  as `main.js verify | apply | recover | check-installer <folder>` (the last
  for [`nothomealone update`](#updating-from-the-servers-shell)). Its verify
  side of the signing rule is a copy of `scripts/release/`'s; one committed
  signed fixture
  (`packages/update-helper/src/release/fixtures/signed-release/`) is checked
  by both.
- **Request:** `/run/nothomealone/update-requests/update.json`, written by the
  app (0600, folder 0700, temp file and rename):
  `{"format":1,"requestId":"<uuid>","version":"X.Y.Z"}`, at most 4 KiB,
  exactly those keys.
- **Downloads:** `SHA256SUMS` (16 KiB at most), `SHA256SUMS.sig` (4 KiB) and
  `nothomealone-<version>-linux-<arch>.tar.gz` (256 MiB) in
  `/var/lib/nothomealone/updates/`, 0600, over https only, at most 5
  redirects. The app checks the signature and the hash before it starts the
  helper, so a bad download fails early; verify checks again on its copies.
- **Pinned reads:** verify opens each folder with `O_NOFOLLOW`, checks it is
  the service user's with mode 0700, opens the file through
  `/proc/self/fd/<folder>/<name>` and checks a regular file, the service
  user's, mode 0600, one link, within its cap, then reads only its copy in
  `work/`.
- **Unpacking:** gzip and ustar with pax `x` headers only; every entry under
  `nothomealone-<version>-linux-<arch>/`. Refused: `..` or absolute names,
  links leaving the top folder, hard links to anything but an earlier file,
  devices, FIFOs, `g` headers, setuid, setgid and sticky bits, more than
  1 GiB. Modes become 0755 or 0644. The release's own `VERSION` and `ARCH`
  must match, and `installer/install.sh` must be there.
- **Helper state:** `/var/lib/nothomealone-update/` (root, 0755):
  `status.json` (0644, read by the app), `staged.json` (what verify
  checked), `journal.json` and `work/`. Each is written to a temp file,
  synced and renamed.
- **Status:** `{format, requestId, fromVersion, toVersion, state, step,
  reason, detail, snapshot, startedAt, updatedAt, finishedAt}`. States:
  `running`, `succeeded`, `rolled-back`, `failed`, `interrupted`. Steps:
  `building` (the app's own, git mode only, before `checking`; see
  [git mode](git-mode.md#updating-from-settings)), `downloading` (the app's
  own), `checking`, `backing-up`, `installing`, `restarting`, `rolling-back`.
  The app counts a run as `interrupted` when
  it says `running`, neither helper unit is active, and it hasn't changed
  for 60 s.
- **Reason codes:** `switched-off`, `busy`, `interrupted`, `bad-request`,
  `download-missing`, `too-large`, `no-space`, `no-pinned-keys`,
  `bad-signature`, `checksum-mismatch`, `not-newer`, `same-commit` (git mode:
  the build is of the commit that runs now), `wrong-architecture`,
  `unsafe-archive`, `build-failed` (git mode: the build failed, ended without a
  status, didn't start or built another commit; the app's own, see
  [git mode](git-mode.md#if-something-fails)), `migrations-missing`,
  `rollback-unsafe`, `backup-failed`,
  `install-failed`, `start-failed`, `unhealthy`, `rollback-failed`. A failed
  rollback's `detail` names the commands to finish by hand; the service is
  left stopped. `migrations-missing` and `rollback-unsafe` are the app's own,
  from the [migration guard](#migration-guard), before the helper starts.
- **Journal phases:** `verified`, `backing-up`, `installing`, `restarting`,
  `rolling-back`, each synced before it starts, with the snapshot and
  whether the new release has started (`dataTouched`). A finished update
  removes the journal. `update-recover` starts the old release after
  `verified` or `backing-up` (result `interrupted`), and rolls back after
  any later phase. A journal whose update already wrote its result, cut
  off before removing it, is only removed. While a journal is unfinished,
  verify refuses a new request as `interrupted`.
- **Apply's order:** stop, `nothomealone backup --pre-update` (the installed
  release), the new `install.sh --apply-update`, start, then `/api/v1/health`
  answers 200 and `/api/meta` the new version within 60 s, and the unit stays
  active with no restart for 30 s more. Rollback: stop, the old version's
  `install.sh --apply-update` (from the journal, not `previous`), then
  `nothomealone restore <snapshot>` if the new release had started, else a
  start and the same health check.
- **The switch:** the marker `/etc/nothomealone/update-from-ui-off` (root,
  0644). Without it the installer copies the rule into
  `/etc/polkit-1/rules.d/`; with it, it leaves the rule out, so an upgrade
  keeps "off". Verify checks the marker itself, and the app reads it on each
  request, so neither needs a restart.
- **polkit:** the installer installs `polkitd` (apt) or `polkit` (dnf) when
  it is missing; under `--apply-update` it only warns.
- **Sandboxes:** verify (`nothomealone-update.service`) has
  `CapabilityBoundingSet=CAP_DAC_READ_SEARCH`, `PrivateNetwork=yes`,
  `IPAddressDeny=any`, `RestrictAddressFamilies=AF_UNIX`, the app unit's
  Protect\* and `SystemCallFilter` set, and starts apply with `OnSuccess=`,
  so it needs no D-Bus. Apply (`nothomealone-update-apply.service`) has
  `CAP_CHOWN CAP_FOWNER CAP_DAC_OVERRIDE CAP_DAC_READ_SEARCH`,
  `ProtectSystem=strict` with `ReadWritePaths=` for the install's paths
  only, and `IPAddressAllow=localhost`. The installer's exposure limits: 1.5
  for verify, 3.0 for apply.

### Migration guard

A migration is known by its tag (`schema_migrations`, from drizzle's
`meta/_journal.json`), and **a shipped tag never changes**. An update goes
ahead only when every tag the database has applied is in both journals:

- **The new release's**, read from the downloaded tarball
  (`server/drizzle/meta/_journal.json`) once its signature checked. Otherwise
  the new release would run a renumbered migration again, or miss one, as
  when a beta built on a branch left the database with tags main later
  renumbered. The run fails as `migrations-missing`.
- **The running release's own.** It takes the pre-update backup and restores
  it on a rollback, and the [restore check](#restore) refuses a database with
  tags its release doesn't know, so the rollback would fail and leave the
  service down. The run fails as `rollback-unsafe`, checked before anything
  is downloaded.

Either way no request is written, the helper isn't started and the service
keeps running; the server's log names the tags. The rule is
`unknownMigrationTags` in `apps/server/src/platform/database/migration-tags.ts`,
which the restore check uses too. The
[shell update](#updating-from-the-servers-shell) runs the same check before it
stops the service.

### The release check

([0020](decisions/0020-release-check.md))

- GitHub's latest-release API, with no version, instance ID or token.
  It checks 1 to 5 minutes after start if the kept answer is older than 6
  hours, then every 6 hours ± 30 minutes.
- **Check now:** once a minute, 10 times an hour at most. A failed check
  keeps the last good answer.
- `UPDATE_CHECK=false` stops every request, under both install methods.
- **Include beta versions** ([0026](decisions/0026-beta-releases.md)), off
  by default: on, a beta (a GitHub pre-release such as `1.4.0-beta.1`)
  counts as the latest release when it is the newest version, so Settings
  offers it. A beta is older than its final release, and `beta.2` is newer
  than `beta.1`.
- **Never back to an older release.** Settings never offers or installs a
  release older than the one running: the latest release the check kept is
  offered only when it is newer, and an older one is refused as
  `update-not-newer` by the server and `not-newer` by the helper. A server on
  a beta newer than the latest release, such as `1.4.0-beta.1` with `1.3.0`
  the latest, isn't taken back, as its database may hold changes the older
  release doesn't know. The screen says so instead of "You're on the latest
  release". The [migration guard](#migration-guard) is the backstop for any
  way back, the shell's included.

#### As built

- **Code:** `apps/server/src/platform/updates/release-check.ts` (the check),
  `release-check-timer.ts` (the timer) and `updates-overview-routes.ts`.
- **The request:** `GET https://api.github.com/repos/<owner>/<repo>/releases/latest`,
  or, with betas included, `GET …/releases?per_page=10` (the newest 10,
  pre-releases among them, refused past 4 MiB), the repository from the
  release's signed `REPOSITORY` file, with only
  `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`
  and `User-Agent: NotHomeAlone`; no cookie or token. Redirects are refused,
  the answer is given up after 15 s and refused past 1 MiB.
- **The answer:** `tag_name` `web-X.Y.Z_mobile-A.B.C`, whose server
  version is `X.Y.Z`, or an older release's `vX.Y.Z` or `X.Y.Z`
  ([0025](decisions/0025-one-release-for-both-apps.md)), or a beta's
  `vX.Y.Z-beta.N`; not a draft, and not a pre-release unless betas are
  included, `html_url` under `https://github.com/<owner>/<repo>/releases/`,
  `published_at` a time; `body` is kept as plain text, cut to 20,000
  characters. 404 means no release yet, a good answer with no latest
  release. With betas included, the list's drafts and entries with another
  tag, such as a mobile-only tag, are skipped, and the highest version by
  SemVer precedence is the latest; an empty list is no release. A failure is
  `rate-limited` (403 or 429), `network` (no answer, a timeout or a
  redirect) or `bad-answer` (anything else).
- **Storage:** `release_checks`, one row per family: the latest release's
  version, tag, URL, notes and publication time (null while there is none),
  `checked_at` (the last good answer), and `failed_at` and `failure`, which
  a good answer clears. A failure keeps the last good answer. Checks that
  overlap, such as the timer's and Check now, share one request, unless the
  setting changed in between. `include_betas` keeps the setting; while it is
  off, a beta kept from a check made while it was on is not offered.
- **The timer:** one `setTimeout` in the app process. At start, 1 to 5
  minutes later when the last attempt (good or failed) is missing or over
  6 hours old, else 6 hours ± 30 minutes after it, at least a minute from
  now; then 6 hours ± 30 minutes after each check. It isn't started under
  `UPDATE_CHECK=false` or without a repository.
- **API:** `GET /api/v1/updates` answers the release running, the repository
  (which the screen's one-liner names), the latest release, the check's state, whether the latest is newer, whether it is older, and whether it is on the running
  release's image tag track (`0.Y` while the major is 0, else the major), the
  availability and the last run; a beta's track is its own version, which
  its image alone is tagged with. `POST /api/v1/updates/check` runs the check
  and answers the same, 200 even when the check failed; once a minute and 10
  times an hour for the instance, else `rate-limited` with `Retry-After`;
  `release-check-off` under `UPDATE_CHECK=false`. `GET` and
  `PUT /api/v1/updates/settings` read and change `includeBetas`; a change
  checks again at once when Check now's limit allows it, else the timer's
  next check follows it. All are for admins.
- **Installs:** `POST /api/v1/updates/install` takes only the latest release
  the check kept; any other version, or none kept, is `update-not-latest`.
- **Development only:** `UPDATE_CHECK_API_ORIGIN` points the check at another
  origin and `UPDATE_CHECK_REPOSITORY` names the repository of a build with
  no `REPOSITORY` file; the server refuses to start with either under
  `NODE_ENV=production`. The e2e tests use them with
  `e2e/support/mock-github-release.ts`.

### Development builds

Every tarball carries a `COMMIT` file, the full sha of the commit it was
built from (`build-tarball.ts --commit`, HEAD's by default). A build made
from a branch rather than a release is a development build: its version is
`<next version>-dev+<sha7>`, the version the web app's next release would
have, worked out as a beta's is (`node --conditions=@nothomealone/source
scripts/release/app-versions.ts --dev`), and it carries a `BRANCH` file too. So the installer orders
1.25.1-dev+abc1234 after 1.25.0 and before 1.25.1, and asks before going back
from it to 1.25.0. The server answers both in `GET /api/v1/updates`'s
`running`. The release check and the helper take no version with `+build`,
so a development build is offered no release and can't update from Settings.

### Settings › Updates

([0014](decisions/0014-updates-screen.md)), for admins, on the web and in the
Android app:

- **A Card with a DescriptionList:** version running, latest release and its
  notes, last check (or when it failed), **Check now**. The last update's
  result is a Badge, and so is "Beta" beside a beta's version.
- **Commit and branch:** the commit the running build was made from, as a
  short sha linking to it on GitHub when the repository is known, and for a
  development build its branch, a "Development build" Badge and a notice that
  releases aren't offered to it.
- **Include beta versions** (web): a switch under the check, hidden while
  the check is off. Turning it on or off checks again and shows the latest
  release it finds.
- **Script, updating from Settings on:** **Install update**, with a recent
  sign-in ([accounts 0008](../accounts-and-access/decisions/0008-session-lifetimes.md)).
  A ProgressBar shows downloading, checking, backing up, installing and
  restarting; the screen waits for the health check, then shows the result.
- **Script, off:** CopyFields with `update-from-ui on` and the one-liner.
- **Container:** an Alert, "Update by pulling the image", with
  `docker compose pull` and `docker compose up -d` to copy.
- **Interrupted:** an Alert with `update-recover` to copy.
- Each install request and its result goes to the audit log
  ([accounts 0015](../accounts-and-access/decisions/0015-audit-log.md)).

## Updating from the server's shell

`sudo nothomealone update` does what the one-line installer does, without its
address to remember:

- **Alone,** it installs the latest release, or says
  `NotHomeAlone X is up to date` and changes nothing when the installed one is
  as new. When the installed one is newer, such as a beta, it says so and
  changes nothing; an older release is installed only with `--version`, which
  asks first, and the installer's warning names a beta. `--version X.Y.Z`
  installs that release, a prerelease such as `1.4.0-rc.1` too, which
  "latest" never names. `--yes` asks nothing; every other option, such as
  `--public-origin`, goes to the installer unchanged.
- **Where from:** the installed release's `REPOSITORY`, written at build time
  ([release signing](release-signing.md#what-a-release-holds)), so the same
  `https://github.com/<owner>/<name>/releases/…/install.sh` the one-liner
  uses, over HTTPS only.
- **How it is trusted:** the wrapper downloads the release's `SHA256SUMS`,
  `SHA256SUMS.sig` and `install.sh` into a root-only folder, each with a size
  cap. The helper's `main.js check-installer <folder>` checks the signature
  against the keys the **installed** release pins, that `SHA256SUMS` lists
  `install.sh` with its hash, and reads the version of the one tarball listed
  for this machine. Only then does the wrapper run that `install.sh` from the
  file, with `--version` set to the version checked, so it installs exactly
  that release; it checks the tarball against the pinned keys it carries, as
  the one-liner does. A compromised download or mirror gets no further than an
  update from Settings could ([Privilege boundary](#privilege-boundary)).
- **Migration guard:** after staging the new release and before stopping the
  service, the installer runs the new release's `cli.js check-migrations`
  (through `nothomealone check-migrations <release folder>`, as the service
  user, reading the database read-only) with the running release's journal as
  `--running-journal`. It applies the [migration guard](#migration-guard)'s
  rule, prints the unknown tags and exits 3, and the installer stops with the
  service still running. `--apply-update` skips it, as the app checked
  already.
- **From a terminal:** it runs from an ordinary SSH session; the service
  user's one-off units never get the terminal as stdin, so the pre-update
  snapshot works there.
- **Not the helper service:** it runs as the admin's root shell and doesn't
  start `nothomealone-update.service`, which stays the one root action for
  updates from Settings. `update-from-ui off` doesn't turn it off.
- **Git mode:** it starts the check and the build, runs the migration check on
  the build, then starts verify and prints the result; `--version` is refused
  ([git mode](git-mode.md#updating)).
- **Container:** the image's `nothomealone update` changes nothing and
  answers with `docker compose pull && docker compose up -d`, run on the host
  from the folder of `compose.yaml`.

## Backups

([0007](decisions/0007-backups.md), [architecture 0009](../architecture/decisions/0009-backups-cover-files.md))

- **One command:** `nothomealone backup` takes a **snapshot**: a `VACUUM INTO`
  copy of the database and hard links of `files/`. The daily schedule, the
  pre-update backup and an admin by hand all run it.
- **Schedule:** the app process runs it once a day, under both install
  methods; there is no systemd backup timer.
- **Write-once files:** the storage port writes a file once under its ID and
  never changes it in place, so a snapshot's files cost no space. Snapshots
  stay on the same filesystem as `files/`, in the
  [files folder](#the-files-folder)
  ([0006](decisions/0006-update-rollback-with-files.md)); how the port does it
  is [architecture 0017](../architecture/decisions/0017-write-once-storage-port.md).
- **Kept on the server:** in `/var/lib/nothomealone/backups/` (in the
  `backups/` of the files folder when one is set), the newest
  daily and manual snapshots, and apart from them the newest pre-update and
  the newest pre-restore ones.
- **Off the server:** `sudo nothomealone backup-target <folder>` sets a folder
  the admin has mounted (USB disk, NAS). After each daily snapshot the app
  writes it there as one `.tar` **archive**, keeping the newest ones. In the
  container the folder is an optional second mount in the Compose file.
- **How many are kept** ([0028](decisions/0028-backup-retention.md)): an admin
  sets each count in Settings › Backups, from 1 to 30. By default 7 daily and
  manual snapshots together, 3 pre-update, 3 pre-restore, and 7 archives.
- **What an archive holds:** the database, the files and `secret.key`.
  **Whoever holds an archive holds everything, the key included**
  ([0008](decisions/0008-secret-key-in-archives.md)).
- Snapshots and archives belong to the service user, mode 0600, folders 0700.

### As built

- **Run time:** 03:00 in the family's time zone, once per local day; a start
  after 03:00 that missed the day catches up 5 minutes later.
- **Snapshot folders:** `backups/<kind>-<UTC timestamp>/`, kind `daily`,
  `manual` (`nothomealone backup`), `pre-update` or `pre-restore`, such as
  `daily-20261213T020000000Z/`, holding `nothomealone.sqlite` and `files/`.
  One is built in `.incoming-<name>/` and renamed once whole.
- **Database copy:** made with `VACUUM INTO` in the data folder's local
  `snapshot-work/`, then copied into `backups/` as a plain file, synced, and
  the local copy removed, for snapshots and the pre-migration copy alike.
  SQLite needs working file locks on the file it writes, and the files folder
  may be a network share (CIFS) that doesn't give them.
- **Kept:** daily and manual snapshots share one pool, so a backup by hand
  takes the oldest one's place; pre-update and pre-restore ones each have
  their own. The counts are in the `backup_retention` table (no row means the
  defaults), read at each pruning, so the `backup` command follows them too.
  Every snapshot prunes all three pools, every archive the archives.
  `pre-migration-*.sqlite` files are the migration's own, never touched.
- **Restore and the counts:** they are in the database, so a restore puts back
  the ones the backup was taken with.
- **Archives:** `nothomealone-<UTC timestamp>.tar` (the snapshot's
  timestamp), written as `.tar.partial` and renamed once whole. Entries:
  `backup.json` (format 1, release, takenAt, kind), `nothomealone.sqlite`,
  `files/<id>` and `secret.key`. Other files in the folder are never touched.
- **Target:** stored in the database alone, also in the container, where the
  same command sets the mounted folder. The install-script wrapper must do the
  root steps first: mount the disk, `chown` the folder to the service user
  with mode 0700, and add a drop-in with `ReadWritePaths=-<folder>` (the unit
  has `ProtectSystem=strict`; the `-` keeps an unplugged disk from stopping
  it), then `daemon-reload` and restart
  ([deploy/README.md](../../deploy/README.md#backups)).
- **Lock:** one backup runs at a time, across the server and the command;
  while a snapshot is taken, the storage port unlinks no file.

### The files folder

([architecture 0008](../architecture/decisions/0008-file-storage.md#amendment-2026-12-20-a-files-folder))

An admin can keep the uploaded files on another disk, such as a bigger or an
external one, so the app and the database run on a small disk. In **Settings ›
Files** (web) the admin types a folder; the field suggests subfolders as they
type, and Tab completes one path part.

- **Layout:** the files folder holds `files/`, `files-incoming/` and
  `backups/` (snapshots, the pre-migration one included). The data folder
  keeps `db/`, `media-work/`, `snapshot-work/` (where each database copy is
  made before it is copied into `backups/`, as SQLite needs working file
  locks, which a network share may not give), the lock, the restore marker and
  `files-folder.json`, which records the folder in use, the folder wanted at
  the next start and any leftover. The default is the data folder, so an
  install that never sets it is unchanged. Snapshots stay beside the files and
  keep hard-linking them, so they cost no space; the backup target (archives)
  can be a third disk.
- **Saving checks the folder:** absolute, exists, the server may enter the
  folders on the way (a desktop's `/media/<user>` automount it may not), is a
  folder, not reached
  through a symlink, not inside the data folder, the current files folder or
  the backup target (nor they inside it), not on the backup target's disk (a
  backup target on the files folder's disk is refused too), and empty (a
  `lost+found` is fine) or holding a NotHomeAlone layout, marked by
  `.nothomealone-files`, left by an earlier move.
- **Pending access:** a folder the server can't write yet is saved as pending,
  and the screen shows how to give access:
  - **Script:** `sudo nothomealone files-folder <folder>` refuses a folder
    holding other files (a `lost+found`, or a layout marked by
    `.nothomealone-files`, is fine) and one under `/home`, `/root`, `/run`,
    `/tmp` or `/var/tmp`, which the unit hides or empties. It gives the folder
    to the service user, writes
    `/etc/systemd/system/nothomealone.service.d/files-folder.conf` with
    `ReadWritePaths=-<folder>` and restarts the service, whose start moves the
    files. Until that start has moved them, the drop-in also keeps the old
    folder writable; then only the new one stays. The `-` keeps an unmounted
    disk from stopping the unit. A stopped service is left stopped: the move
    runs at its next start, and running the command again afterwards narrows
    the drop-in.
  - **Container:** mount a host folder owned by uid 10001 at, for example,
    `/files` in `compose.yaml`, run `docker compose up -d`, then choose `/files`.
  - `files-folder [<folder> | --data-folder]` is the server command;
    `sudo nothomealone files-folder --data-folder` moves back to the data
    folder.
- **The move happens at the next start**, under the data lock and before
  anything reads the files. When a hard link works between the two folders,
  the files and snapshots are linked into place. Otherwise, across disks or
  across two mounts of one disk (systemd's `ReadWritePaths=` and container
  volumes are such mounts), each file is copied into `.moving/`, fsynced and
  renamed into place, and the snapshots' hard links are kept. Before a copy
  free space is checked, and progress is logged every 10 seconds. A copy
  across disks can delay the start. The configured folder switches only once
  everything is across; then the old `files/`, `files-incoming/` and
  `backups/` are removed. If it is stopped midway, the old folder is still
  whole and serving, and the next start goes on. A stop waits for the write
  in flight, which a slow share can hold up, so the unit's `TimeoutStopSec=`
  is 5 minutes. Files (and backups) are copied without an owner change, since
  the unit's syscall filter forbids one.
- **CIFS/SMB share:** the mount's options (`uid`, `file_mode`, `dir_mode`)
  decide who owns the files and their modes. Mount it with `uid=` set to the
  service user; a share that refuses a mode change is logged as a warning
  once and the move goes on. A refused mode change on any other disk stops
  the move, and the files stay where they are.
- **Restore** puts the files into the files folder in use now and keeps the
  setting, which lives in `files-folder.json`, not the database. It never
  starts a move, and stages the files under the files folder.

#### Problems shown in Settings › Files

If the new folder can't be used at start, the server starts from the old
folder and Settings › Files says why. Fix the cause and restart; the move is
tried again.

| Shown | Meaning | What to do |
|---|---|---|
| Folder missing | The folder isn't there at start | Make it, or mount the disk, then restart |
| Disk not mounted | The disk of the new folder isn't mounted, so the path is an empty mount point | Mount it (check `/etc/fstab`), then restart |
| Not writable | The service user can't write there | Script: `sudo nothomealone files-folder <folder>`. Container: owner uid 10001, then `docker compose up -d` |
| Folder not empty | Something other than a NotHomeAlone layout is in it | Choose an empty folder, or empty this one |
| Out of space | The new disk can't hold the files and snapshots | Free space, or choose a bigger disk |
| Move failed | A copy or rename failed; the log has the reason | Read `journalctl -u nothomealone` (container: `docker compose logs`), fix it, restart |
| Pending | Saved, but the server can't write the folder yet | Follow the steps the screen shows |

The server **refuses to start** when the folder in use lacks the
`.nothomealone-files` marker the move left in it, for example because its disk
isn't mounted: it would otherwise serve an empty mount point. Mount the disk and
start it again. (The disk's device number can't tell, as it changes with the
order the disks are found in at boot.)

### Settings › Backups

([0015](decisions/0015-backups-screen.md)), for admins, on the web and in the
Android app:

- An Alert at the top while the last daily snapshot or its copy failed.
- **On the server:** the last snapshot (time, size, ok or failed Badge with
  the reason), the next run, the kept snapshots as a list, each with its
  `restore` command in a CopyField, and **Back up now**.
- **Off the server:** the target folder, or "Not set" with the
  `backup-target` command (the Compose mount in the container); the last
  archive's time and result; free space on the target.
- **Backups to keep** (web only): how many of each kind are kept, saved with
  a recent sign-in.
- Free space on the data folder's disk and the files folder's disk against the
  upload reserve; the one with the least free counts.
- No restore button: restore stays a server command.

As built:

- **API:** `GET /api/v1/settings/backups` answers the screen whole;
  `POST /api/v1/settings/backups/snapshots` takes a `manual` snapshot, waits
  for it and answers the new status with 201, `backup-busy` (409) while a
  backup runs, or `backup-failed` (500), whose detail names no path. Both are
  admin only; Back up now needs no recent sign-in and writes no audit entry.
- **Backups to keep:** `GET` and `PUT /api/v1/settings/backups/retention`
  answer and change the four counts, admin only. The change needs a recent
  sign-in and writes a `settings.changed` audit entry. It deletes nothing
  itself: the next backup prunes to the new counts.
- **`INSTALL_METHOD`:** `script` by default; the container image sets
  `container`. The screen builds the `restore` and `backup-target` commands
  in that form (`sudo nothomealone …`, or `docker compose …`).
- **Target:** shown only; it is set and cleared by `backup-target` alone.
- **Failure:** `backup_status.daily_failure` keeps the last daily run's
  failure context (`target-missing`, `not-mounted`, `not-writable`,
  `out-of-space`, `snapshot-failed`), null once a run succeeds.

### Alerts to admins

Platform notification types, for admins only, delivered by
[notifications](../notifications/spec.md#admin-alerts) (in-app list, web
push, settings per type, quiet hours):

- **Backup failed** ([0016](decisions/0016-backup-alerts.md)): a failed
  daily snapshot, or a failed or skipped copy off the server, with the
  reason. One per failed day; manual and pre-update backups send none.
  While it stands, Settings › Backups and each admin's Today show an Alert.
- **Backups work again:** once the next daily snapshot and copy succeed.
- **Free space low** ([0017](decisions/0017-free-space-alert.md)): checked
  hourly and after each backup. It fires under twice the reserve (4 GB by
  default), and again under the reserve, when uploads stop. The space is the
  least free of the data folder's disk and the files folder's disk. Each line fires
  once until space recovers past it by 5% of the reserve. Also checked at
  start and when an upload is refused for the reserve. Which lines fired is
  kept in the `free_space_alerts` table, so a restart doesn't alert again.

The types, their params and their texts already exist
([notifications › Admin alerts](../notifications/spec.md#admin-alerts)); the
backup run only fires them:

- `backup-failed`, params `context` (the reason: `target-missing`,
  `not-mounted`, `not-writable`, `out-of-space` or `snapshot-failed`) and
  `day` (`YYYY-MM-DD`).
- `backups-work-again`, no params.
- After each backup, the run calls `FreeSpaceWatch.check()`.

## Restore

([0009](decisions/0009-restore-command.md))

`sudo nothomealone restore <snapshot or archive>`:

1. stops the service;
2. keeps the current database and files as a snapshot;
3. puts back the database and files, and `secret.key` from an archive;
4. starts the service and checks its health.

On a new server: install, then restore an archive.

**In the container** ([0021](decisions/0021-restore-in-the-container.md)),
stopping the app stops the container, so restore runs in a one-off one:

```sh
docker compose stop nothomealone
docker compose run --rm nothomealone nothomealone restore <path>
docker compose start nothomealone
```

There, restore skips its own stop and start. The server and restore both take
the data volume's lock, so a restore refuses under a running server, and a
server can't start during a restore. The archive is read from the data volume
or the backup-target mount.

### As built

- **Lock:** `<DATA_DIR>/nothomealone.lock` (0600), an exclusive SQLite lock
  (`fcntl`), freed when its process dies. The server takes it before
  touching the data and holds it until it stops; restore's data step takes
  it too. The other server commands don't, so they still run beside the
  server.
- **Marker:** `<DATA_DIR>/restore-in-progress`, naming the source, exists only
  while the data is swapped in. While it is there the server and every
  other command refuse with "A restore was interrupted; run restore
  <source> again". Running restore again is the way out.
- **Files folder:** the files go into the files folder in use now and the
  setting stays as it is; restore never starts a move. Staging is under the
  files folder, so the swap is a rename on one filesystem.
- **Steps:** the data step stages the source in `.restore-<ts>/` (in the files folder for the files).
  It copies the database, hard-links a snapshot's files (or extracts an
  archive's) at mode 0444, and checks the staged database. It then keeps
  the current data as a `pre-restore-<ts>` snapshot and renames the staged
  data into place. Any failure before the swap leaves the data and the
  backups folder as they were.
- **Kept:** the newest `pre-restore` snapshots, in a pool of their own
  ([how many](#backups));
  a snapshot being restored is never pruned by the one the restore takes.
- **Key:** a differing archive key keeps the old one as `secret.key` in the
  `pre-restore` folder, so restoring that folder puts it back. A key in the
  data folder is replaced. A key given as a credential or a Docker secret is
  never written: a differing key is written as
  `<DATA_DIR>/restored-secret.key` (0600): the root step installs it over
  `/etc/nothomealone/credentials/secret.key`; in the container the admin
  replaces the secret with it before `start`. The server refuses to start
  while that file differs from its key, and removes it once they match.
- **Refused, changing nothing:** a damaged database (current or backup), a
  backup whose database has a migration this release doesn't know ("taken
  by a newer release"), an unsafe or malformed archive (`..`, absolute
  names, links, unknown entries, a key that isn't 32 bytes), and too little
  free space.
- **Root:** on a systemd host, restore stops the unit, runs the data step
  through `systemd-run` as the service user, installs a pending key, starts
  the unit and polls `/api/v1/health` at `LISTEN_HOST:LISTEN_PORT` (loopback
  for a wildcard address) for 30 s. As root without systemd it is
  refused: run it as the service user.

### As built (container)

- **Release assets:** `compose.yaml` and `image-digest.txt`, both in the signed
  `SHA256SUMS`. Updating is `docker compose pull && docker compose up -d`; a
  pinned digest is updated by editing it.
- **Tags:** the Compose file follows the major `X`, or `0.Y` while the major is
  0, so a new major is an edit of the tag.
- **Runtime:** host networking with the app on 127.0.0.1, run as uid 10001 (give
  a backup-target folder to that uid), with the key at `/run/secrets/secret.key`.
- **Restore of a key:** when the key comes from the secret, the archive's key
  is left as `/var/lib/nothomealone/restored-secret.key` in the data volume.
  Copy it out with `docker compose cp`, set it as `secret.key` (owner 10001,
  mode 0400), remove the leftover and start the app.
