# 0001: WebSocket with numbered events and replay on reconnect

Live updates travel over one WebSocket at `/api/v1/events`. Each event carries
a sequence number, and a client that reconnects gets the events it missed from
a short in-memory buffer, or is told to refetch.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

the-office pushes domain events over a `ws` WebSocket at `/api/events`; the
web app invalidates queries on each event. It has no replay: events sent
while a tab is offline are lost, and every query is refetched on reconnect
([the-office-code-architecture.md](../../architecture/research/the-office-code-architecture.md#live-updates)).
A phone in a shop reconnects often. The mobile app must receive live updates
too ([architecture 0006](../../architecture/decisions/0006-api-shape-and-versioning.md)).

## Decision

- **Transport:** a WebSocket (`ws`) at `/api/v1/events`, on the server's own
  HTTP server, authorised as in
  [architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md).
- **Subscribe by event type:** the client sends the event types it wants;
  modules declare which domain events reach screens.
- **Event shape:** every event has `type`, `occurredAt` and `sequence`, plus
  its own fields; shapes are zod schemas in `packages/contracts`. The
  `sequence` is one counter for the whole server, growing by one per event it
  publishes, so a client sees gaps for the types it didn't subscribe to.
- **Clients refetch, they don't patch:** an event maps to queries the client
  invalidates.
- **Stream id:** the server's answer to a subscription carries a stream id,
  made when the server process starts. A sequence means something only
  within its stream.
- **Catch-up:** on reconnect, the client sends the stream id and the last
  `sequence` it saw. The server replays the later events of the client's
  types from a short buffer. It tells the client to refetch everything when
  the stream id is not its own or the events are no longer in the buffer.
- **Buffer in memory:** the buffer lives in the single server process, which
  fits one container. A server restart empties it and starts a new stream, so
  after a restart every client refetches everything.
- **Web push is separate:** clients that are closed get notifications by web
  push ([product 0011](../../product/decisions/0011-across-modules.md)), not
  over this socket.

## Reasons

- WebSocket works in browsers and native apps, and the-office already proves
  this design.
- A sequence number fixes the-office's catch-up gap without refetching every
  screen after each dropped signal.
- An in-memory buffer needs no table and no extra service on a 2 GB server.

## Alternatives rejected

- **Server-Sent Events:** plain HTTP with a built-in resume (`Last-Event-ID`),
  but one-way, so subscribing takes separate requests, and a native client
  needs a library; no gain over a socket the server already handles.
- **WebSocket with refetch-everything on reconnect, as in the-office:**
  wasteful for a phone that reconnects often.
