# 0005: The helper service only updates from Settings, on by default

The helper service's one job is updating from Settings: it verifies a release
and applies it, with rollback. It is on by default and the admin can switch it
off on the server.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable has three root helpers (mount, folder, update), each a
polkit-gated oneshot unit the app starts after writing a request file, and an
unprivileged backup unit; updating from Settings is off until the admin
switches it on ([helpers research](../research/not-unreachable-helpers.md)).
NotHomeAlone has no SMB mounts or shared folders.

## Decision

- **One root action:** update from Settings, as not-unreachable's verify and
  apply units: verify checks the release with the keys the installed release
  pins ([0013](0013-release-signing.md)) and refuses anything not newer; apply
  runs the new installer, restarts the service and checks its health, rolling
  back on failure ([0006](0006-update-rollback-with-files.md)).
- **On by default.** `sudo nothomealone update-from-ui off` removes its polkit
  rule; `on` puts it back. The helper rechecks the switch itself.
- **Not in the helper:** backups, which run as the service user
  ([0007](0007-backups.md)); no mount or folder helper.
- The container image has no helper ([0002](0002-install-methods.md)).

## Reasons

- A family won't use SSH to update, so updates from Settings must work out of
  the box.
- The helper installs only a newer release signed with pinned keys, so a
  compromised app can do little with it.
- Backups need no root, so they don't widen the root boundary.

## Alternatives rejected

- **Off by default, as in not-unreachable:** most families would never switch
  it on and would stay on old releases.
- **Also backups to a NAS it mounts itself:** mounting is the widest privilege
  not-unreachable has, and the admin can mount a disk with the system's tools.
- **No helper, updates over SSH only:** too hard for a family.
