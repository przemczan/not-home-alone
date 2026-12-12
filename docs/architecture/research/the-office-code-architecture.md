# the-office's code architecture, for a family hub

How the-office lays out a module and pushes live updates to the web app,
against not-unreachable's simpler layout, and what each implies for modules
switched on or off. Facts and trade-offs, read on 2026-12-12; no decisions.

## How to read this

- **Sources:** the-office at `main`, commit `29cb520934`; not-unreachable at
  `main`, commit `cfaf7b9512`. Paths are relative to each repository's root.
- **Marks** and **figures** as in [the-office-stack.md](the-office-stack.md#how-to-read-this).
- The stack, layer by layer, is in [the-office-stack.md](the-office-stack.md).

## Module layout — adapt

### the-office

- **A module is a bounded context** (`docs/spec/5.3-modules.md`); 24 of them
  in `apps/service/src/modules/`, beside shared plumbing in
  `apps/service/src/platform/`.
- **Layers** (`apps/service/docs/module-template.md`): `domain/` (entities,
  rules, domain events), `ports/` (what the application needs, as abstract
  classes used as Nest injection tokens), `application/` (use cases as
  application services) and `adapters/` (`http/`, `postgres/`, `websocket/`,
  `office-actions/`).
- **Root files:** `index.ts` is the public entry (the Nest module, the
  application services, the domain events); `index.domain.ts` holds pure
  domain values; `<name>.module.ts` binds each port to its adapter.
- **Rules,** enforced by the oxlint rules `office/module-boundaries` and
  `office/workspace-boundaries` (`tools/lint-rules/src/plugin.ts`):
  - layers import only inward: adapters → application → ports → domain;
  - another module is reached only through its `index.ts`; none reads
    another's tables;
  - only adapters import `@the-office/contracts`;
  - the platform never imports a module; no import cycles.
- **How modules talk:** a module calls another's application service, or
  subscribes to its domain events on the global `EventBus`
  (`apps/service/src/platform/events/event-bus.ts`). Services save first and
  publish after. Where two modules need each other, one declares a port the
  composition root binds, or offers a registry the other fills at start.
- **Domain style:** entities are readonly records; a change is a function
  returning `{ record, event }`; refusals carry every reason in the UI's
  words and map to 422 (`module-template.md`, "A business module").

### not-unreachable

- 18 feature folders in `apps/server/src/modules/`, each with `routes.ts`,
  `service.ts`, `repository.ts`, `schema.ts` and `index.ts`, tests beside
  them (`apps/server/src/modules/files/`, `sessions/`); cross-cutting HTTP in
  `apps/server/src/http/`, shared plumbing in `apps/server/src/modules/platform/`.
- No ports, no domain events, no injection container; a guard checks each
  route's contract `access` level before its handler runs
  (`docs/design/domain.md`, rule 5).

### Trade-offs

- **Fit:** shopping list, notes, chat, tasks and events are small modules.
  The four layers keep a module replaceable and testable, but cost several
  files per use case. *Estimate:* for a CRUD-heavy module, half of the files
  would be plumbing between layers.
- **What carries over without Nest:** the boundary rules, `index.ts` as the
  only entry, domain events, and the lint rules that enforce them. Ports as
  injection tokens need Nest or another container.
- **Mobile app:** the layout is server-side only; contracts at the adapter
  edge keep the API shape separate from the domain, which helps when the API
  is versioned for an older mobile app.

## Switching modules on or off

- **the-office has no module switch.** Every Nest module is imported into
  `AppModule` at build time (`apps/service/src/app.module.ts`;
  `module-template.md`, "Adding a module"). Per-Project Feature switches
  (`projects.features`) exist, but they gate features, not modules.
- **not-unreachable has none either**; its modules are always on.
- **What the layout implies for a switch:**
  - A module's surface is already in one place: its `index.ts`, its Nest
    module, its routes, its `websocket/` forwards and its contracts. A switch
    has a clear set of things to gate.
  - Gating at start (load the Nest module or not) needs a restart and breaks
    any module that imports the switched-off one's application service.
  - Gating at run time (every module loaded; routes, navigation and forwarded
    events refuse or hide when off) needs no restart but needs a check in
    each adapter, such as a guard per route.
  - Modules that react to another's domain events keep working when the
    other is off, as they only listen; direct calls to its application
    services don't.
  - Tables stay in one database either way; migrations run for every module,
    on or off, under both repos' "migrate at start" (`apps/service/src/platform/database/migrations.ts`;
    `apps/server/src/modules/platform/migrations.ts`).
- The choice, gating at run time, is [modules 0003](../../modules/decisions/0003-switching-at-run-time.md).

## Live updates

### How the-office pushes them

1. **A change emits a domain event.** An application service saves, then
   publishes on the `EventBus` (`module-template.md`, "What the platform
   gives a module").
2. **A module forwards what the web sees.** Its `adapters/websocket/` calls
   `WebEventForwarding.forward(EventClass, toWebEvent)`, or `forwardToUser`
   for one user only (`apps/service/src/platform/websocket/web-event-forwarding.ts`).
   Events nobody forwards stay in the service.
3. **One socket per tab.** `EventStream` (`ws` `8.22.0`) takes the HTTP
   server's `upgrade` at `/api/events`
   (`apps/service/src/platform/websocket/event-stream.ts`); only a signed-in
   device may connect, after Host and Origin checks (`docs/spec/5.1-shape.md`).
   Signed-out devices are closed with code `4401`; each socket's device is
   checked again every 60 s.
4. **The client subscribes by event type:** `{type:"subscribe", events,
   threadId?}`; the server answers `subscriptions` (with `webAppBuild`, so a
   stale tab can offer a reload) and then sends `{type:"event", event}`;
   every event has `type` and `occurredAt` (`packages/contracts/src/events.ts`).
5. **The web app refetches, it doesn't patch.** An event maps to query keys
   that TanStack Query invalidates
   (`apps/web/src/api/event-stream-provider.tsx`).
6. **Reconnect and catch-up:** the client backs off through
   `RECONNECT_DELAYS_MS` (`apps/web/src/api/event-stream.ts`). There is no
   replay or cursor: on each new subscription every query is refetched, and
   events sent while disconnected are lost (comment in
   `event-stream-provider.tsx`).
7. **Idle sockets** stay open for 130 s (`IDLE_CONNECTION_TIMEOUT_MS`,
   `apps/service/src/platform/http/idle-connections.ts`).

### Trade-offs for a family hub — carry over, adapt catch-up

- **Carry over:** events from domain events, forwarded per module, keep live
  updates inside the module contract: a module declares which events reach
  screens. Invalidate-and-refetch keeps the client simple and the server the
  only source of truth.
- **Adapt:**
  - *Catch-up:* refetch-everything on reconnect suits a desktop tab; a phone
    in a shop with poor signal reconnects often. A cursor or `since`
    parameter would refetch only what changed.
  - *Offline:* refetching can't merge offline edits to the shopping list;
    that needs its own design ([live-updates](../../live-updates/README.md#open-questions)).
  - *Permissions:* `forward` sends an event to every client subscribed to
    its type, `forwardToUser` to one user's clients
    (`web-event-forwarding.ts`, `event-stream.ts`); per-member visibility in a
    family hub would need a filter between the two.
  - *Mobile app:* the socket is authorised by the signed-in device's cookie
    session; a native app would need the same session or a token on the
    upgrade request (the API question in the [README](../README.md#open-questions)).
- **not-unreachable** has no live updates (`docs/security/review.md`, "No
  WebSockets"), so nothing to compare here.
