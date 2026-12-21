# 0027: Git mode for test instances

A test instance can be locked to one branch of one repository, build its head
on the server and install it, with the same verify, apply and rollback as a
release. The guide is [git mode](../git-mode.md).

- **Status:** accepted by the CTO, 2026-12-21. Amends
  [0005](0005-helper-service.md) and [0013](0013-release-signing.md), whose
  guarantee holds for release mode only. Amended 2026-12-21: branches can be
  switched, which widens the guarantee
  ([amendment](#amendment-2026-12-21-switching-branches)).

## Context

A beta ([0026](0026-beta-releases.md)) comes from `main` and is signed. A
change on a branch could only reach a server by a release, or by hand. A test
instance that follows a branch needs a tarball built from it, and a build runs
the branch's code: scripts, dependencies and tests.

## Decision

- **Git mode is chosen at the first install** with `--update-from-git <URL>
  --branch <NAME>`, and recorded in root-owned `config.env`
  (`NOTHOMEALONE_UPDATE_SOURCE=git`, `NOTHOMEALONE_UPDATE_REPOSITORY`,
  `NOTHOMEALONE_UPDATE_BRANCH`). Only root editing that file changes it.
  Nothing in the UI or the API does.
- **Two plain systemd units, run as `nothomealone-build`,** hardened and with
  `/var/lib/nothomealone` and the credentials out of reach:
  `nothomealone-update-git-check.service` fetches the one branch and works out
  the version, running no repository code; `nothomealone-update-build.service`
  builds exactly the commit the check recorded. Neither takes an argument from
  the app.
- **Verify reads the mode from `config.env`,** never from the request, takes
  the tarball only from the build user's `out` folder, and checks its hash,
  version, commit and branch against `built.json` and `config.env`. It
  refuses a build of the commit that runs now as `same-commit`. Apply and
  rollback are unchanged.
- **The guarantee:** in release mode a compromised app can at most ask for a
  newer release signed with the keys the release pins. In git mode, **a
  compromised app can at most build and install the head of the configured
  branch**. **Push access to that branch amounts to root on the instance.**
  The app never builds and never hands root a tarball; it only controls when
  the check or the build starts.
- **The polkit rule** lets the service user start verify and the two new
  units. `update-from-ui off` removes it, and the helper rechecks the switch
  in both units, so git mode doesn't build with updates from Settings off.
- **For test instances only,** never for family data you care about.

## Reasons

- The branch is trusted because the admin names it at install, so the
  decision about what code may run stays with root, not with the app.
- Building as a user that can't reach the data or the credentials, with the
  OOM killer pointed at it, keeps a hostile or heavy build away from the app.
- Verify, apply and rollback stay one path, so a build gets the same backup,
  migration guard and health check as a release.

## Alternatives rejected

- **One templated build unit with an instance argument:** the app would pass
  the argument, and so choose what builds. Two fixed units take none.
- **Building as root:** the branch's code would run with all of root's power.
- **Building inside verify:** verify is root with almost no capabilities and
  no network, and must stay small enough to review; a build needs both.
- **A CI build of the branch without a release,** a workflow artifact the
  instance downloads: the fallback if building on a small server proves too
  slow. Noted, not built.

## Consequences

- A test instance trusts whoever can push to its branch. Use a protected
  branch and a repository you control.
- A build needs 2 GiB of memory plus swap at least and 4 GiB free in
  `/var/lib`; the installer refuses less. Build time on a small server is not
  measured yet.
- Updating from Settings in git mode comes in a later Task; until then
  `sudo nothomealone update` does it.

## Amendment, 2026-12-21: switching branches

A git-mode instance can now switch branches from Settings › Updates
([switching branches](../git-mode.md#switching-branches)). This widens the
guarantee.

- **The guarantee:** **anyone who can push a branch to this repository can run
  code as root on this instance.** `NOTHOMEALONE_UPDATE_BRANCHES` in
  `config.env` (`--branches` at the first install) is a glob that narrows that
  to the branches it matches; `main` is always allowed. A compromised app can
  at most select one of those branches and build and install its head.
- `NOTHOMEALONE_UPDATE_BRANCH` is the branch the instance starts on. The
  branch it is on is the build user's `selected-branch`, which only the build
  user's units write. **The app never writes it,** and passes no argument to a
  unit. It names a branch only in a switch request, which a third unit,
  `nothomealone-update-switch.service`, reads as untrusted and checks against
  the glob.
- **The repository still comes only from the root-owned `config.env`.**
- **Verify checks the build's `BRANCH`** against `selected-branch` and the
  glob.
- **The tag check in the app is a convenience; the pre-update guard is the
  safety net.** A switch needs the target branch to know every migration tag
  the database applied. It can't catch a migration rewritten under the same
  tag; the guard on the built tarball still runs before every install.
- When the selected branch is deleted on the remote, the check selects `main`
  and says so. Nothing installs by itself.
