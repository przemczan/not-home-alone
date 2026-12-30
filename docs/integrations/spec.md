# Integrations spec

What a family can connect, who allows it, what each connection may reach, how
an item shows what it was made through, and what ends when. Each kind has its
own page, linked below. **Built** on the server and in the web app. The mobile
app has "Just say it", what an item was made through, the notifications and
[places for connections](home-assistant.md#places-for-connections); connections themselves are managed on the web only.
[try-out.md](try-out.md) says what was tried, and what wasn't yet: real Claude, a
real Home Assistant and a real AI provider.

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
  which of the [places a Parent ticked](home-assistant.md#places-for-connections) a
  member is at, and only if that member chose it.
- **Chat, Documents and Location start off** for assistants and AI.

## Settings › Integrations

An admin screen, with a recent sign-in for every change. It calls integration
sessions apps; webhooks add their own section with their own parts.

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
| Choose whether connections may know which ticked places they are at | [with control of their location](home-assistant.md#who-chooses) | yes | yes |
| Tick a place for connections | no | yes | only an admin who is a Parent |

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
| A member who lets connections know is removed, or Location is switched off | — | They are gone, or everyone is unknown everywhere | No more events | — |
| Webhooks (the module) is switched off | — | — | Nothing is recorded or sent; what waits is dropped | — |

- A ticked module a member loses and gets back works again, with no new sign-in.
- **A restored backup** brings back the connections it holds, tokens included,
  even one ended since. The restore's result says so and links to Settings ›
  Integrations. Webhook events waiting in a backup are dropped on a restore.

## Product choices

These choices were made where nothing was agreed with the user, who can still
change any of them.

**The first eight** are built. The CTO accepted them in the user's place (Auto mode) at the design
Gate of the [screen design](/tasks/80dcc188-447c-4329-b7a2-f9bac1f43663)
on 2026-12-26. The user hasn't confirmed them personally.

1. An admin must allow assistants first, and picks which modules they may use.
2. A Child can't connect an assistant, and uses "Just say it" only if an admin
   allows Children.
3. An assistant with Chat ticked reads General and family rooms, never direct
   messages or private rooms.
4. An assistant with Location ticked finds the family's places by name, and
   learns nobody's position nor which places they are at.
5. Outside calendars are a tick of their own for an assistant, off to start.
6. An integration session reads Calendar, Shopping list and Tasks only.
7. Home or away needs the member to share their location with someone in the
   family; choosing it alone doesn't make the phone send positions. This ended with
   [0008](decisions/0008-places-for-connections.md), as the user decided on
   2026-12-28.
8. "Just say it" sends no family names, so an unclear name is left for the
   member to pick.

**Places for connections** made ten more, **built**. The CTO accepted them
in the user's place (Auto mode) at the Gate of its
[design](/tasks/b5c4d3dd-b929-4ea5-bca8-81ec1e870cb9) on 2026-12-29. They are
numbered 1 to 10 in the [design](design/places-for-connections.html#approve):

9. A yes from before covers only what the member shares. Those who don't share are
   asked once, by a notification.
10. A Parent's yes for a Child covers only what the Child shares with their parents,
    and never starts the Child's phone.
11. Members are told about a new tick, not asked. It counts at once.
12. One switch covers all connections, webhooks and ticked places.
13. The whole family sees which places are ticked. Only a Parent changes it.
14. Each place has its own answer: at, not at or unknown.
15. The old home or away answer says `unknown` for at least 12 months.
16. App 0.11.0 loses the choice until it is updated. Until then it is on the web.
17. After the upgrade admins are told once to update the integration and which
    webhooks to set up again.
18. The choice's screen is called "What connections know", in Polish "Co wiedzą
    połączenia".

**One location switch** changes some of these. **Built on the server and in the web app**, not yet in the mobile app
([location 0012](../location/decisions/0012-one-location-switch.md)): choice 9 asks a member
when nobody sees them any more, choice 12 becomes "Share with integrations" under the
location switch, and the name in choice 18 goes. Its own 14 choices are in its
[design](../location/design/one-switch.html#approve).

## Gaps in the platform

What the platform didn't cover before, and how the build closed each:

| Gap | Now | Needed by |
|---|---|---|
| A caller that isn't a member | Built: a caller is a member or a connection, and only a route whose access says so lets a connection in | all; [api.md](api.md#which-routes-a-connection-may-call) |
| Recording what an item was made through | Built: the `made_through` table, one for every module | [above](#what-an-item-was-made-through) |
| Search across modules | Built: every module an assistant can use answers `ModuleSearch`, which `find` calls | the `find` action |
| Repeats of an add | Built: what an assistant adds is recognised as what an integration session sends is, in `handled_requests` | assistants |
| Events recorded with the change | Built: a module publishes an event in its change's transaction, which keeps it for the webhooks and sends it live after the commit | [webhooks.md](webhooks.md#none-lost) |
| Arrived and left as events, and which places connections may know | Built on the server: Location publishes them for the places a Parent ticks | [home-assistant.md](home-assistant.md#places-for-connections) |
| Outgoing requests with a body | Built: `OutgoingRequests` sends to public addresses, or only to home ones when asked to | the AI provider, webhooks |
| Admin routes in a module | Built: a module's route may ask for an admin | the Webhooks module |

**Memory:** nothing here adds a process or a model. The server was
[measured with everything connected](../architecture/decisions/0019-memory-baseline.md#everything-connected-measured-on-the-built-server)
against the memory baseline.
