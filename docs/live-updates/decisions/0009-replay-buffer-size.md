# 0009: The replay buffer keeps 30 minutes of events, at most 5,000

The in-memory replay buffer keeps the last 30 minutes of events, capped at
5,000. A client further behind refetches everything.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

On reconnect the server replays missed events from an in-memory buffer, or
tells the client to refetch everything
([0001](0001-websocket-with-replay.md)). The server has 2 GB of memory
([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md)).
Events are thin, about 300 bytes each. A phone in a shop or a pocket drops
its connection for minutes; a family makes few events.

## Decision

- The buffer keeps the events of the **last 30 minutes**, capped at **5,000
  events**, whichever is fewer.
- About 2 MB at worst.
- A client whose last `sequence` is no longer in the buffer refetches
  everything.
- Typing events aren't counted toward the buffer or kept in it
  ([0002](0002-live-changes-per-module.md)).

> Typing events aren't counted toward the buffer or kept in it. (the answerer)

## Reasons

- 30 minutes covers a shop trip or a phone in a pocket.
- The cap guards only against a burst; a family rarely comes near it.
- After a longer gap, refetching is cheaper than replaying.

## Alternatives rejected

- **The last 1,000 events, no time limit:** a quiet day keeps hours of
  events nobody will replay; a burst drops them in minutes.
- **24 hours kept in SQLite:** a write per event for little gain.
