# Live updates spec

Changes show up on every open screen as they happen, without a reload, over
one WebSocket with numbered events. The open questions are in the
[README](README.md#open-questions).

## What is known

- Live updates are a cross-cutting part of the app, not one module's.
- The [shopping list](../shopping-list/spec.md) is the first example: an item
  added or ticked off by one member shows at once for the others.

## Transport and events

Decided in [0001](decisions/0001-websocket-with-replay.md):

- One WebSocket per open screen at `/api/v1/events`, authorised like the API:
  the cookie with an Origin check from browsers, the `Authorization` header
  from native apps ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).
- The client subscribes by event type; modules declare which domain events
  reach screens.
- Every event has `type`, `occurredAt` and `sequence`; shapes are zod schemas
  in `packages/contracts`.
- Clients invalidate and refetch the affected queries; they don't patch.
- On reconnect the client sends the stream id and its last `sequence`; the
  server replays from an in-memory buffer, or tells it to refetch everything.
  A server restart starts a new stream, so every client refetches everything.
- Closed clients get notifications by web push, a separate channel
  ([product 0011](../product/decisions/0011-across-modules.md)).

## The mobile app

The future native mobile app uses the same socket and events, with its bearer
token ([architecture 0006](../architecture/decisions/0006-api-shape-and-versioning.md#how-a-native-mobile-app-uses-it)).
