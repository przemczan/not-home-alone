# Integrations spec

What a family can connect, who allows it, what each connection may reach, how
an item shows what it was made through, and what ends when. Each kind has its
own page, linked below. **Designed, not built yet**, but for:

- integration sessions on the server, with their modules and what an item was
  made through, and Settings › Integrations in the web app, which manages them;
- [home or away](home-assistant.md#home-or-away) on the server, with the
  [events](home-assistant.md#events) for connections. No app has a screen yet to
  choose it or to mark Home;
- [notifications](home-assistant.md#sending-a-notification) and
  [tasks](home-assistant.md#creating-a-task) from an integration session, on the
  server. The web app names Home Assistant as who made its task; no app shows
  "Added by Home Assistant" yet;
- an assistant's [sign-in](assistants.md#signing-in) on the server, its limits
  and its end, and the MCP server with its [actions](assistants.md#actions). The
  web app has no screen to connect one yet;
- the [AI provider](ai-provider.md) and "Just say it", on the server and in the
  web app;
- [webhooks](webhooks.md) on the server. The web app has no screen for them yet.

## Connections

A **connection** is anything outside NotHomeAlone that the family lets in or
sends to. There are four kinds:

| Kind | Made by | Acts as | Reaches |
|---|---|---|---|
| [Assistant](assistants.md) | a member, once an admin allows assistants | that member | the modules they ticked |
| [Integration session](home-assistant.md), such as Home Assistant or a script | an admin | itself, under its own name | shared items only |
| [Webhook](webhooks.md) | an admin | nobody: it only receives | the events chosen for it |
| [AI provider](ai-provider.md), at most one | an admin | nobody: it only answers | the sentence a member types |

- Everything is **off until the family turns it on**.
- No connection ever gets a member's position or route, reads an account or
  admin route, deletes anything, or posts in chat. The most one can learn is
  that a member is [home or away](home-assistant.md#home-or-away), and only if
  that member chose it.
- **Chat, Documents and Location start off** for assistants and AI.

## Settings › Integrations

An admin screen, with a recent sign-in for every change. Built for integration
sessions, which it calls apps, and for the AI provider; assistants and webhooks
add their own sections with their own parts.

- It lists every connection: its name and kind, who made it, what it may reach
  and when it was last used. Members' assistants are listed too, but never what
  they did or read.
- An admin ends any connection at once. Ending one can't be undone.
- **"Members can connect an assistant"** is off by default. Beside it, the
  admin picks the modules an assistant may be offered: Calendar, Tasks,
  Shopping list and Notes to start with, and Chat, Documents and Location only
  if the admin adds them. A module the admin takes out stops working in every
  assistant at once, and works again once it is back. Turning the switch off,
  after a warning that says how many there are, ends every assistant.
- Each member has **Account › Assistants**: their own assistants, the modules
  each may use, when it was last used, and **End**. They change the ticked
  modules there too.
- Connections are managed in the web app only.

## Who may do what

| | Child | Parent | Admin |
|---|---|---|---|
| Allow assistants for the family, and the modules they may use | no | no | yes |
| Connect an assistant of their own, once allowed | no | yes | yes |
| Make, change and end integration sessions, webhooks and the AI provider | no | no | yes |
| End another member's assistant | no | no | yes |
| Use "Just say it" | only if an admin allows Children | yes | yes |
| Choose whether connections may know they are home | [with control of their location](home-assistant.md#who-chooses) | yes | yes |
| Say which place is Home | no | yes | yes |

## What an item was made through

- An item **added** through a connection keeps that for good. A **change**
  through one shows until someone next changes the item directly.
- An assistant's reads as the member's, with the assistant named: "Added by
  Anna through Claude", "Changed by Anna through Claude". An integration
  session's names only itself: "Added by Home Assistant".
- The name shown is the connection's name now. It stays after the connection
  has ended.
- What a member confirms in "Just say it" is their own, so it shows nothing.
- What connections do in modules isn't in the audit log, as what members do
  isn't ([accounts 0015](../accounts-and-access/decisions/0015-audit-log.md)).
  **Making, changing and ending** a connection is, and so are allowing
  assistants and changing the AI provider. No entry holds a token, a secret, a
  key or a webhook's path.

## What ends when

| What happens | Assistant | Integration session | Webhook | AI provider |
|---|---|---|---|---|
| The connection is ended | Its tokens stop working at once | The same, and its open sockets close | What waits is dropped | Its key is deleted |
| Its member, or the admin who made it, is removed or disabled | Ends | Stays: it is the family's | Stays | Stays |
| The member becomes a Child | Ends | — | — | — |
| All of a member's sessions end for safety: a password reset, `reset-admin` | Ends | Stays | Stays | Stays |
| The member signs out of a device, or of all of them | Stays | — | — | — |
| The member's permission on a module drops | Follows it at once | — | — | Follows it at once |
| A module is switched off | Its actions are gone, and come back with it | Its routes answer as for a member, its events stop | Its waiting events are dropped | It isn't suggested |
| The member who shared home or away is removed, or Location is switched off | — | They are gone, or everyone is unknown | No more events | — |
| Webhooks (the module) is switched off | — | — | Nothing is recorded or sent; what waits is dropped | — |

- A ticked module a member loses and gets back works again, with no new sign-in.
- **A restored backup** brings back the connections it holds, tokens included,
  even one ended since. The restore's result says so and links to Settings ›
  Integrations. Webhook events waiting in a backup are dropped on a restore.

## To confirm

These are product choices this spec made where nothing was agreed yet. They hold
once the user approves the [screen design](/tasks/80dcc188-447c-4329-b7a2-f9bac1f43663).

1. An admin must allow assistants first, and picks which modules they may use.
2. A Child can't connect an assistant, and uses "Just say it" only if an admin
   allows Children.
3. An assistant with Chat ticked reads General and family rooms, never direct
   messages or private rooms.
4. An assistant with Location ticked finds the family's places by name, and
   learns nobody's position nor whether they are home.
5. Outside calendars are a tick of their own for an assistant, off to start.
6. An integration session reads Calendar, Shopping list and Tasks only.
7. Home or away needs the member to share their location with someone in the
   family; choosing it alone doesn't make the phone send positions.
8. "Just say it" sends no family names, so an unclear name is left for the
   member to pick.

## Gaps in the platform

What the build must add, as the platform doesn't cover it today:

| Gap | Today | Needed by |
|---|---|---|
| A caller that isn't a member | Every caller has a `memberId`, and a `member` route would let a connection in | all; [api.md](api.md#which-routes-a-connection-may-call) |
| Recording what an item was made through | Nothing | [above](#what-an-item-was-made-through) |
| Search across modules | Built: every module an assistant can use answers `ModuleSearch`, which `find` calls | the `find` action |
| Repeats of an add | Built: what an assistant adds is recognised as what an integration session sends is, in `handled_requests` | assistants |
| Events recorded with the change | Built: a module publishes an event in its change's transaction, which keeps it for the webhooks and sends it live after the commit | [webhooks.md](webhooks.md#none-lost) |
| Arrived and left as events, and which place is Home | Presence is worked out, but dropped when nobody has an alert; "home" is only an icon | [home-assistant.md](home-assistant.md#home-or-away) |
| Outgoing requests with a body | Built: `OutgoingRequests` sends to public addresses, or only to home ones when asked to | the AI provider, webhooks |
| Admin routes in a module | Built: a module's route may ask for an admin | the Webhooks module |

**Memory:** nothing here may add a process or a model. The build measures the
server with everything connected against the
[memory baseline](../architecture/decisions/0019-memory-baseline.md).
