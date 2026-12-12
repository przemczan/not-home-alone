# 0011: `setup-link` for the first admin, `reset-admin` for a locked-out one

Two server commands, run as the service user in its sandbox: `setup-link`
prints a new set-up link while no admin exists, and `reset-admin <username>`
lets a locked-out admin back in.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

The installer prints a one-time set-up link, a command on the server prints a
new one, and the same command is the last resort for a locked-out only admin;
its name and form are installation's
([accounts 0005](../../accounts-and-access/decisions/0005-first-admin.md)).
not-unreachable's CLI wrapper runs `setup-link` and `reset-admin` as the
service user in a transient unit
([helpers research](../research/not-unreachable-helpers.md#the-cli-wrapper)).

## Decision

- **`sudo nothomealone setup-link`:** prints a new set-up link (1 hour,
  single use) while no admin exists; refused once one does.
- **`sudo nothomealone reset-admin <username>`:** prints a one-time, 1-hour
  link where that admin sets a new password and a new second factor.
- Both run as the service user with the service's sandbox, through the CLI
  wrapper `/usr/local/bin/nothomealone`; no root action and no helper.
- In the container: `docker compose exec nothomealone nothomealone
  setup-link` or `reset-admin …` ([0002](0002-install-methods.md)).

## Reasons

- Access to the server is the last proof left (accounts 0005).
- Two names make a reset an explicit act, apart from first set-up.
- Neither needs root, so the root boundary stays the helper alone.

## Alternatives rejected

- **One `setup-link` command for both:** hides a reset of an existing admin
  behind a first-set-up name.
- **In the helper service, from the UI:** a locked-out admin can't reach the
  UI, and it would widen the root boundary.
