# 0022: What building webhooks and connections changes in 0018

[0018](0018-webhooks-and-home-assistant-later.md) stays the base: a Webhooks
module, a durable outbox, HMAC, ids only, and Home Assistant's integration in a
repository of its own. This adds what it left open, and what assistants need.

- **Status:** settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7). Amends [0018](0018-webhooks-and-home-assistant-later.md). **Built.**

## Context

- 0018 has the Webhooks module subscribe to domain events and write them in the
  same transaction. Today events go out from memory after the commit, so a
  subscriber can't.
- An assistant (MCP) needs addresses outside `/api/`, where today every unknown
  path answers the web app's page.
- The rest of what the platform lacks is listed in
  [integrations › Gaps in the platform](../../integrations/spec.md#gaps-in-the-platform).

## Decision

- **One call records an event.** A module makes it inside its transaction. It
  writes the outbox row when a webhook wants the event, and publishes the live
  event after the commit. Modules don't know about webhooks.
- **The signature** is HMAC in the Standard Webhooks form, and the body adds the
  path to read the item at
  ([integrations 0006](../../integrations/decisions/0006-webhook-delivery.md)).
- **New event types** for a chore's approval and for home or away, since
  [replaced](../../integrations/decisions/0008-places-for-connections.md)
  ([list](../../integrations/api.md#events-for-connections)). They are additive,
  so they stay in `v1`.
- **Admin routes in a module:** a module's route may ask for an admin, beside
  view, edit and a secret link.
- **Routes are closed to connections** unless the route table opens them.
- **A module brings its assistant actions** in its definition, as it brings its
  search. The platform runs the MCP server in the same process.
- **Outside `/api/`:** `/mcp`, `/oauth/` and `/.well-known/`, with the caller
  lookup, rate limits and origin check that run only under `/api/` today. They
  follow the MCP and OAuth standards, not our API version.
- **Outgoing requests** gain a guarded POST. An address in the home network is
  allowed by a tick on that webhook or AI provider. Loopback is refused for a
  webhook, and allowed for the AI provider with the same tick, as a local model
  often listens only there.

## Reasons

- One call for both keeps the socket and the webhooks telling the same story,
  and a module can't forget one of them.
- Actions beside the module's own services reuse its permission checks.
- Closed by default, a new route can't open to a connection by being forgotten.

## Alternatives rejected

- **The Webhooks module listening to live events:** a crash after the commit
  loses them.
- **A separate process for MCP or delivery:** memory a 2 GB server needs
  ([0019](0019-memory-baseline.md)).
- **MCP under `/api/v1/`:** its versions aren't ours, and members type the
  address by hand.
