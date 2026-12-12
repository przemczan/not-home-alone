# Architecture spec

The stack and the code architecture start from the-office's, with an API a
future native mobile app can use. This page holds only what is known so far;
the open questions are in the [README](README.md#open-questions).

## What is known

- **Stack:** the suggested starting point is the-office's. For orientation,
  the-office today is a TypeScript monorepo (npm workspaces, Node from
  `.nvmrc`): a NestJS service, a React and Vite web app, a shared contracts
  package of zod schemas for HTTP and WebSocket, a design system package,
  PostgreSQL, and oxlint, Prettier, Vitest and Playwright for checks
  (its `AGENTS.md`).
- **Code architecture:** the suggested starting point is the-office's:
  modules as bounded contexts, each with `domain/`, `application/`, `ports/`
  and `adapters/` layers, talking through application services and domain
  events, with shared plumbing in a platform layer.
- Both are suggestions to confirm or change in research and grilling.
- Features are [modules](../modules/spec.md) that can be switched on or off.
- Changes reach open screens live ([live-updates](../live-updates/spec.md)).
- **Mobile app later:** a native mobile app will come. Its code is out of
  scope, but the API, sign-in and live updates must not block it.
- It installs with a script and a helper service
  ([installation](../installation/spec.md)).
