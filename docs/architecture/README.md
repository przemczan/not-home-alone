# Architecture

NotHomeAlone's stack and code architecture, starting from the-office's, and
an API that a future native mobile app can use.

- [spec.md](spec.md): what is known about the stack and the code architecture.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [modules](../modules/README.md), [live-updates](../live-updates/README.md), [installation](../installation/README.md).
- Reference: the-office's `AGENTS.md` (Project layout and defaults) and `apps/service/docs/module-template.md`.
- Reference: not-unreachable's `docs/design/stack.md` (Fastify, SQLite, one process serving the API and the web app).

## Open questions

- Which parts of the-office's stack and code architecture carry over, and which are too heavy for a family hub? (Research)
- Which database: PostgreSQL as in the-office, or SQLite as in not-unreachable, for a small home server? (Grilling)
- Which server framework: NestJS as in the-office, or Fastify as in not-unreachable? (Grilling)
- How is the API shaped (REST with shared contracts, versioned), so the mobile app can use it as the web app does? (Grilling)
- How does the mobile app sign in to the API: the same sessions, or tokens? (Grilling, with [accounts-and-access](../accounts-and-access/README.md))
- Where are uploaded files stored, and how are they backed up? (Grilling)
- Which minimum server does it target (such as a Raspberry Pi with 2 GB of memory), and what does that rule out? (Grilling)
- Do the module contract and the live updates fit the chosen architecture, in a walking skeleton? (Prototype)
