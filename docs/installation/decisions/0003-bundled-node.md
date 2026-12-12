# 0003: Each release ships its own Node 24; the system's Node is never touched

Every release tarball carries a private Node 24 and a prebuilt better-sqlite3,
one tarball per architecture. The install never installs, replaces or
refuses the system's Node.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable installs Node 24 from NodeSource with pinned keys when
`/usr/bin/node` is missing and refuses any other major, which may bite on a Pi
that already runs other software
([install research](../research/not-unreachable-install.md#packages-and-node)).
NotHomeAlone runs on Node 24 ([architecture 0011](../../architecture/decisions/0011-checks-and-tooling.md))
with the native module better-sqlite3 ([architecture 0002](../../architecture/decisions/0002-sqlite-database.md)).

## Decision

- One release tarball per architecture (x64, arm64), holding Node 24 at
  `/opt/nothomealone/<version>/node/` and better-sqlite3 prebuilt for it.
- The service, the helper service and the CLI run that Node, never
  `/usr/bin/node`.
- **Node security releases:** the system's Node updates never reach this
  Node, so a Node security release means a new NotHomeAlone release.

## Reasons

- Never conflicts with other Node software on the same server.
- The Node and the native module are built together, so they always match.
- The runtime is covered by the release signature
  ([0013](0013-release-signing.md)), and no package repository is added.

## Alternatives rejected

- **Node 24 from NodeSource, another major refused (not-unreachable):** a Pi
  already running another Node can't install NotHomeAlone.
- **NodeSource, another major replaced:** breaks the other software on the
  server.
