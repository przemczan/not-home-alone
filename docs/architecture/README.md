# Architecture

NotHomeAlone's stack and code architecture, starting from the-office's, and
an API that a future native mobile app can use.

- [spec.md](spec.md): what is known about the stack and the code architecture.

## Decisions

None yet.

## Research

- [the-office-stack.md](research/the-office-stack.md): the-office's stack against not-unreachable's, layer by layer, marked carry over, adapt or replace.
- [the-office-code-architecture.md](research/the-office-code-architecture.md): the-office's module layout and live updates push, and what they imply for switching modules.

## Links

- [Docs index](../README.md)
- [modules](../modules/README.md), [live-updates](../live-updates/README.md), [installation](../installation/README.md).
- Reference: the-office's `AGENTS.md` (Project layout and defaults) and `apps/service/docs/module-template.md`.
- Reference: not-unreachable's `docs/design/stack.md` (Fastify, SQLite, one process serving the API and the web app).

## Open questions

- Which database: PostgreSQL as in the-office, or SQLite as in not-unreachable, for a small home server? (Grilling)
- Which server framework: NestJS as in the-office, or Fastify as in not-unreachable? (Grilling)
- How is the API shaped (REST with shared contracts, versioned), so the mobile app can use it as the web app does? (Grilling)
- How does the mobile app sign in to the API: the same sessions, or tokens? (Grilling, with [accounts-and-access](../accounts-and-access/README.md))
- Where are uploaded files stored, and how are they backed up? (Grilling)
- How is every piece of data keyed by family ([product 0001](../product/decisions/0001-one-family-per-instance.md)) while the instance holds one? (Grilling)
- Which translation library and file format carry the UI text in Polish and English ([product 0003](../product/decisions/0003-ui-languages.md)), and can the mobile app share them? (Grilling)
- Which minimum server does it target (such as a Raspberry Pi with 2 GB of memory), and what does that rule out? (Grilling)
- Do the module contract and the live updates fit the chosen architecture, in a walking skeleton? (Prototype)
- Keep the-office's four module layers (domain, ports, application, adapters) and its boundary lint rules, or use not-unreachable's lighter routes, service and repository layout? (Grilling)
- If not NestJS, how are ports bound without an injection container: plain constructor wiring or a small container? (Grilling)
- How does a native mobile app get the API's shapes: OpenAPI generated from the zod contracts, or a TypeScript-based mobile app? (Grilling)
- Do uploads need to be resumable (tus, as in not-unreachable) for phones on poor signal? (Grilling)
- Do backups cover uploaded files as well as the database? (Grilling, with [installation](../installation/README.md))
- How much memory do the candidate stacks use idle and under a family's load on the minimum server? The research notes only estimate it. (Prototype)
- Which Node line: 22 as in the-office or 24 as in not-unreachable, and npm or pnpm workspaces? (Task)
