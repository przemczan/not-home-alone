# 0005: The first admin comes from a set-up link the installer prints

On a fresh install the installer prints a one-time set-up link; whoever opens
it becomes the first admin. The same command is the last resort for a locked-out admin.

- **Status:** Amended by [0028](0028-demo-mode.md), 2026-12-19: in demo mode no admin needs a second factor. Agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

not-unreachable's installer prints `/setup#<token>`; every page leads to set-up
until an admin exists, and an admin who lost everything is reset on the host
([sign-in research](../research/not-unreachable-sign-in.md#sign-in-paths)).
How the install works is [installation](../../installation/README.md)'s.

## Decision

- The installer prints a **set-up link**: valid 1 hour, single use. A command
  on the server prints a new one.
- Until an admin exists, every page leads to set-up.
- The person who opens it picks a username, display name and password, enrols
  a second factor and saves recovery codes
  ([0003](0003-second-factor-and-passkeys.md)) before the session is active.
  They become a Parent marked admin ([0009](0009-roles.md)).
- **Last resort:** when the only admin loses their password or passkey and
  their recovery codes, and no other admin can help
  ([0010](0010-several-admins.md)), the same server command gives them a way
  back in. Its name and exact form are the installation Grilling's.
- Exception: on a server in demo mode the set-up link may skip the second
  factor and the recovery codes ([0028](0028-demo-mode.md)).

## Reasons

- Proven in not-unreachable; nobody else on the home network can take the
  instance before the parent who installed it.
- Access to the server is the one proof that is always left.

## Alternatives rejected

- **The first person to open the site becomes admin:** anyone on the network
  could take it first.
- **A command-line step that creates the admin:** asks a parent to type a
  password into a terminal, and skips the second factor in the browser.
