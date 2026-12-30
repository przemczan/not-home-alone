# Integrations

How a family connects NotHomeAlone to its own assistant (MCP), Home Assistant,
other services through webhooks and an AI provider, and decides what each may
see and change. **Built** on the server, in the web app and in the mobile app.
[Places for connections](home-assistant.md#places-for-connections) came with server 1.31.0
and app 0.13.0.
[try-out.md](try-out.md) says what is still to be tried.

The mobile app manages no connections: that stays on the web.

With nothing connected, NotHomeAlone stays as private as it is today.

- [spec.md](spec.md): the connections, who allows and makes them, what each may reach, how an item shows what it was made through, what ends when, the product choices the user can still change, and the gaps in the platform.
- [assistants.md](assistants.md): connecting an assistant, its sign-in, the 14 actions, and text from outside.
- [home-assistant.md](home-assistant.md): the integration session, notifications and tasks under its own name, places for connections, what is left of home or away, and events.
- [webhooks.md](webhooks.md): addresses, the request and its signature, retries and giving up.
- [ai-provider.md](ai-provider.md): the two kinds of provider, "Just say it", what is sent, and what a member sees when it fails.
- [api.md](api.md): the tables, routes and live-update events.
- [try-out.md](try-out.md): what was tried on a running server, what wasn't, and the steps to try it with real Claude.
- [design/integrations.html](design/integrations.html): the screens for the web app and the Android app, in light and dark, English and Polish: Settings › Integrations, connecting an assistant, webhooks, the AI provider, "Just say it", home or away, how an item shows what it was made through, and the notifications, with their empty, loading, error and offline states. It ends with the new shared parts, the spec's eight product choices and what the design assumed where the spec is silent. **Built in the web app: Settings › Integrations for apps, assistants, webhooks and the AI provider, connecting an assistant, "Just say it", and how an item shows what it was made through. Built in the mobile app: "Just say it", how an item shows what it was made through, and the notifications.** The home or away screens were built and are gone, replaced by those below. One self-contained file that opens offline.
- [design/places-for-connections.html](design/places-for-connections.html): **Approved, built and released in server 1.31.0 and app 0.13.0.** The screens of decision 0008 for the web app and the mobile app, in light and dark, English and Polish: what connections know, the offer, pausing and stopping, the tick on a place, webhooks to set up again, and the notifications. It starts with a working phone and the ten choices approved with it. They replace the home or away screens above.

## Decisions

- [0001](decisions/0001-connections-and-who-allows-them.md): An admin allows assistants before a member connects one; a Child can't connect one.
- [0002](decisions/0002-assistant-sign-in.md): An assistant signs in with OAuth on the server itself, with short tokens that work only for MCP.
- [0003](decisions/0003-assistant-actions.md): Fourteen actions, none of which deletes; text from outside is marked and starts off.
- [0004](decisions/0004-what-an-integration-session-may-do.md): An integration session only reads, plus three abilities an admin turns on; a task it makes has no member as owner.
- [0005](decisions/0005-home-or-away.md): One place is Home; home, away or unknown, only for members who chose to share it. **Replaced by 0008**; the server no longer runs it.
- [0006](decisions/0006-webhook-delivery.md): Webhooks carry ids, are written with the change, and are retried for about two days.
- [0007](decisions/0007-ai-provider-and-just-say-it.md): One AI provider, off by default; only the sentence, the date, the time zone and the language are sent.
- [0008](decisions/0008-places-for-connections.md): A Parent ticks places; connections learn which of them a member is at, even one who shares with nobody. Replaces 0005. **Built.**
- [location 0012](../location/decisions/0012-one-location-switch.md): One location switch decides every use; the choice becomes "Share with integrations" under it, and a paused or off member is `unknown`. Replaces parts of 0008. **Built on the server and in the web app**, not yet in the mobile app.

## Research

- [research/mcp-and-claude.md](research/mcp-and-claude.md): what Claude and apps on a computer need from an MCP server, from the official docs.
- [research/home-assistant.md](research/home-assistant.md): what a Home Assistant integration needs from the server.
- [research/ai-apis.md](research/ai-apis.md): the OpenAI-compatible and Claude APIs, as far as "Just say it" needs them.

## Links

- [Docs index](../README.md)
- The guides: [connect Claude](../guides/connect-claude.md), [Home Assistant or a script](../guides/connect-home-assistant-or-a-script.md), [receive a webhook](../guides/receive-a-webhook.md) and [connect an AI provider](../guides/connect-an-ai-provider.md).
- [architecture 0018](../architecture/decisions/0018-webhooks-and-home-assistant-later.md) and [accounts 0023](../accounts-and-access/decisions/0023-integration-session.md): what this builds on, with what changes in them in [architecture 0022](../architecture/decisions/0022-webhooks-and-connections.md) and [accounts 0031](../accounts-and-access/decisions/0031-connections.md).
- [location 0002](../location/decisions/0002-child-control-and-consent.md): who decides about a Child's location.
- [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1): the Initiative that builds it.
- [Home Assistant integration for NotHomeAlone](/work/initiatives/c06b81d0-1293-4c4a-9efd-4f8f1e3f08d7): the integration installed in Home Assistant, in a repository of its own.
- [Connections learn which family places a member is at](/work/initiatives/1eaea6b0-2a8b-491f-b514-bab0ec4bf9e6): the Initiative that builds decision 0008.

## Open questions

- Does it work with real Claude, a real Home Assistant, a real AI provider and on
  a real Pi? [try-out.md](try-out.md) has the steps.

The product choices the user hasn't confirmed personally are in
[spec.md › Product choices](spec.md#product-choices); what the build added to the platform is in
[spec.md › Gaps in the platform](spec.md#gaps-in-the-platform).
