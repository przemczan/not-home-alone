# Live updates

How a change one member makes reaches every other open screen, and the mobile
app later, without a reload.

- [spec.md](spec.md): what is known about live updates.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): the transport and the API.
- [modules](../modules/README.md): which events a module publishes.
- [the-office-code-architecture.md](../architecture/research/the-office-code-architecture.md#live-updates): how the-office pushes live updates, and its catch-up gap; [the-office-stack.md](../architecture/research/the-office-stack.md#live-updates-transport--carry-over-adapt-catch-up): WebSocket against Server-Sent Events.
- Reference: the-office's WebSocket event stream (`apps/service/src/platform/`, `packages/contracts/src/`).

## Open questions

- Which transport: WebSocket as in the-office, Server-Sent Events, or both? (Grilling)
- Which changes are live in each module, and which only show on the next load? (Grilling)
- How does a screen catch up after being offline, such as a phone in a shop with poor signal? (Grilling)
- How are the shopping list's offline changes queued and their conflicts resolved? Offline for the shopping list only is [decided](../product/decisions/0011-across-modules.md). (Grilling)
- Are push notifications part of live updates, or a domain of their own, for web and the mobile app? (Grilling)
- Does a live update respect permissions, so a member only gets events for what they may see? (Task)
