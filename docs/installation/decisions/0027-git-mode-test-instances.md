# 0027: Git mode for test instances

A test instance can be locked to one branch of one repository, build its head
on the server and install it, with the same verify, apply and rollback as a
release. The guide is [git mode](../git-mode.md).

- **Status:** accepted by the CTO, 2026-12-21. Amends
  [0005](0005-helper-service.md) and [0013](0013-release-signing.md), whose
  guarantee holds for release mode only.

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
