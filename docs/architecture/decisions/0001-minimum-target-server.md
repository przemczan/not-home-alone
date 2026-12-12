# 0001: A 64-bit server with 2 GB of memory, such as a Raspberry Pi 4 or 5

NotHomeAlone must run well on a Raspberry Pi 4 or 5 with 2 GB of memory, on
arm64 or x86-64, 64-bit only. Every other stack choice fits this budget.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

A family runs NotHomeAlone on its own server, often a single-board computer
under the TV or a small spare box. The install goal is one container, one
secret and one volume ([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).
Neither the-office nor not-unreachable publishes memory figures; the research
only estimates them ([the-office-stack.md](../research/the-office-stack.md#how-to-read-this)).

## Decision

- **Minimum server:** 2 GB of memory, a 64-bit system, on arm64 (a Raspberry
  Pi 4 or 5) or x86-64.
- **Ruled out:** 32-bit systems, servers with 1 GB, a second database server
  beside the app ([0002](0002-sqlite-database.md)), and runtimes or services
  that need more than a few hundred MB idle.
- The whole app is one Node process: the API, the web app's static files, live
  updates and the database.

## Reasons

- A 2 GB Pi is the usual family home server, and cheap.
- 64-bit is what the Node and native-module toolchain builds for first.
- A fixed budget makes each later choice easy to judge: does it fit next to
  the app in 2 GB?

## Alternatives rejected

- **A Raspberry Pi with 1 GB:** too tight for Node, the web build and a
  family's uploads together, with no gain for most families.
- **Any small x86-64 box with 4 GB, no Pi:** leaves out the most common home
  server.
