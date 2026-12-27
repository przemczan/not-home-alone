# 0018: Three rules keep webhooks and Home Assistant possible later

Nothing is built now. Event shapes are public and versioned with the API;
webhooks would be a module with a durable outbox; Home Assistant would be an
outside integration on the REST API and the events socket.

- **Status:** Amended by [0022](0022-webhooks-and-connections.md) (how the outbox is filled, the signature's form, new events, and what assistants add), 2026-12-26. Agreed, 2026-12-12, in [Grilling: API lifecycle: versions, old mobile apps and the OpenAPI file](/tasks/1658340d-fd56-40e6-a19a-b124d8e76e11).

## Context

Outgoing webhooks and Home Assistant come later
([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).
Live updates send domain events over `/api/v1/events` from an in-memory
buffer that a restart empties
([live-updates 0001](../../live-updates/decisions/0001-websocket-with-replay.md)).
Modules talk through application services or domain events
([0004](0004-module-layers.md)).

## Decision

- **Event shapes are public:** they are zod schemas in `packages/contracts`,
  versioned with the API ([0006](0006-api-shape-and-versioning.md),
  [0013](0013-api-version-lifetime.md)), and carry IDs, not whole records; a
  receiver reads the record through the API, with its own permissions.
- **Webhooks, later:** a module subscribing to domain events, writing each to a
  durable outbox table in the same transaction and delivering from it, each
  request signed with HMAC.
- **Home Assistant, later:** an integration outside this repository, using the
  REST API and `/api/v1/events` with an integration session an admin makes.
  What that session is stays with
  [accounts-and-access](../../accounts-and-access/README.md#open-questions).

> Accounts has no 'integration session' yet. Add it as a tagged question to
> docs/accounts-and-access/README.md (who creates it, its scope, how it is
> revoked) instead of defining it here, and name it in the Handover note.
> (the answerer)

## Reasons

- The event contract and the session model are the parts hard to change
  later; fixing the first now costs nothing and avoids an API break.
- IDs only means an event never leaks a record past the receiver's
  permissions.
- An outbox survives a restart, which the live updates buffer doesn't.

## Alternatives rejected

- **Settle only the event shapes:** leaves the delivery path open to a design
  that loses events on restart.
- **Settle nothing now:** the first webhook could force a change in every
  event's shape.
