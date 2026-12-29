# Integrations: data, routes and events

What the server keeps for [Integrations](spec.md), the routes, which existing
routes a connection may call, and the events it may get. The build settles the
exact shapes in `packages/contracts`.

## Where it lives

- **Accounts:** connections, their tokens and the assistant's sign-in, as
  sessions and permissions are there.
- **Platform:** the MCP server, the made-through record, the AI provider and
  outgoing requests. Each module brings its assistant actions in its
  definition.
- **The Webhooks module:** webhooks, the outbox and delivery.
- **Location:** Home, each member's choice, and home or away.

## Tables

Each has `family_id`.

| Table | Holds |
|---|---|
| `connections` | the kind (`assistant` or `integration-session`), name, who made it, the member an assistant acts as, when it was made, last used and ended, the three abilities, and for an assistant its app and whether outside calendars count. An ended row stays, for its name |
| `connection_modules` | the modules it may reach |
| `connection_tokens` | hashes only: an integration session's token; an assistant's access and refresh tokens, with their ends |
| `oauth_clients`, `oauth_codes` | registered apps with their ways back; codes, hashed |
| `assistant_settings` | whether members may connect an assistant, and the modules offered |
| `made_through` | module, item, the connection it was added through and the one it was last changed through |
| `handled_requests` | repeats recognised: connection, key, result; deleted after a day |
| `webhooks` | name, address, home-network tick, events, sealed secret, state |
| `webhook_outbox`, `webhook_deliveries` | each event once; its tries per webhook, next try and result |
| `ai_provider` | kind, address, home-network tick, sealed key, model, the form of request, what it may suggest, whether Children may use it |

- `tasks.owner_id` is nullable, with `owner_connection_id` beside it and a
  check that exactly one is set.
- `location_places` gets a Home mark, at most one per family; Location keeps
  each member's choice. With [0008](decisions/0008-places-for-connections.md) the
  mark becomes a tick that any number of places may have.

## Routes

**Connections**, for an admin with a recent sign-in, under
`/api/v1/integrations`:

| Route | Does |
|---|---|
| `GET /connections` | Every connection, assistants included |
| `POST /connections` | Makes an integration session; answers its token once |
| `PATCH /connections/:connectionId` | Its name, modules and abilities |
| `POST /connections/:connectionId/token` | A new token; the old one ends |
| `DELETE /connections/:connectionId` | Ends one of any kind |
| `GET`, `PUT /assistant-settings` | Whether members may connect one, and the modules offered |
| `GET`, `PUT`, `DELETE /ai-provider`; `POST /ai-provider/test`, `/ai-provider/models` | The AI provider; the key is answered only as `keySet` |

**A member's own:** `GET /api/v1/account/assistants`, and `PATCH` and `DELETE`
on `/:connectionId`. **Webhooks**, for an admin: `/api/v1/webhooks`, with
`/:webhookId`, `/:webhookId/secret`, `/:webhookId/test` and
`/:webhookId/deliveries`.

`PUT /ai-provider` answers `ai-provider-not-tested` when it would turn on a
connection no test has passed.

**"Just say it":** `GET /api/v1/just-say-it` answers whether the caller may use
it now, for which kinds, and who a sentence is sent to.
`POST /api/v1/just-say-it` takes the sentence with who the member was told reads
it, and answers the suggestions. Its errors: `ai-provider-off`,
`ai-provider-changed`, `ai-provider-not-answering`, `ai-provider-needs-admin`,
`ai-answer-not-usable`, and 429.

**Home or away:** `GET`, `PUT /api/v1/location/home-or-away/me`, and
`/:memberId` for a Parent and a Child without control.
`PUT`, `DELETE /api/v1/location/places/:placeId/home` marks Home.

### Places for connections, not built

With [decision 0008](decisions/0008-places-for-connections.md), which holds the
answers and what the old routes then answer:

| Route or event | Replaces |
|---|---|
| `GET /api/v1/integrations/places`, with Know who is home | `GET /api/v1/integrations/home-or-away`, which stays and says `unknown` for everyone |
| `GET`, `PUT /api/v1/location/connections/me` and `/:memberId` | `/api/v1/location/home-or-away/me` and `/:memberId` |
| `PUT`, `DELETE /api/v1/location/places/:placeId/connections` | `/api/v1/location/places/:placeId/home` |
| `PUT /api/v1/location/sending/phone` | `/api/v1/location/reminders/phone`, which stays for older apps |
| `location.member-arrived-at-place`, `location.member-left-place` with `memberId` and `placeId` | the four home or away [events](#events-for-connections) |

A webhook's answer gains `setUpAgain`, and its `events` may be empty.

### Assistant sign-in

Outside `/api/`, so each counts itself in the platform's rate limit of 600
requests a minute, beside [its own](assistants.md#signing-in).

| Route | Does |
|---|---|
| `GET /.well-known/oauth-protected-resource` and `…/mcp` | Names `{PUBLIC_ORIGIN}/mcp` and its sign-in server |
| `GET /.well-known/oauth-authorization-server` | The issuer is `PUBLIC_ORIGIN`; PKCE `S256`, client metadata documents, public clients (`none`), scopes `family` and `offline_access` |
| `GET /connect-assistant` | The page in the web app; it reads and allows through `/api/v1/assistant-sign-in` |
| `POST /oauth/register` | Dynamic registration |
| `POST /oauth/token` | Code and refresh, form-encoded; errors as OAuth's, `invalid_grant` for a dead token |
| `POST /oauth/revoke` | Ends the connection |
| `POST /mcp` | The MCP server, stateless. No token: 401 with `WWW-Authenticate` naming the metadata. An unexpected `Origin`: 403 |

- Any other path under `/.well-known/`, `/oauth/` or `/mcp/` answers 404, not
  the web app's page.
- The answer that sends the member back carries `iss`. Modules are ticked on the
  page, not asked for as scopes.
- Protocol: MCP 2026-07-28, and the older versions that begin with
  `initialize`, through the official TypeScript SDK, version 2.

### Which routes a connection may call

A route refuses an integration session with 403 `not-for-connections` unless
the route table opens it. A route that needs an ability the connection lacks
refuses it with 403 `connection-ability-needed`. These are open:

| Route | Needs |
|---|---|
| `GET /api/v1/integrations/this-connection` | a token |
| `GET /api/v1/integrations/members`: id, name and colour | a token |
| `GET /api/v1/calendar/occurrences` without `outside`, `/calendar/events/:eventId` | Calendar view |
| `GET /api/v1/shopping-list/lists`, `/lists/:listId` | Shopping list view |
| `GET /api/v1/tasks` (`all` and `completed`), `/tasks/:taskId` | Tasks view |
| `POST /api/v1/integrations/tasks`: answers `taskId` | Create tasks, and Tasks view |
| `POST /api/v1/integrations/notifications`: `memberIds` null for everyone | Send notifications |
| `GET /api/v1/integrations/home-or-away`: members who share it, and `everyoneOut` | Know who is home |
| `/api/v1/events` | a token |

An assistant's token opens none of them: only `/mcp`.

## Made through, in answers

Items gain optional `addedThrough` and `changedThrough`, each with the
connection's `id` and `name`, and the `memberId` an assistant acts as, null for
an integration session. That is additive, so it stays in `v1`
([architecture 0006](../architecture/decisions/0006-api-shape-and-versioning.md)).
A task made by an integration session answers the connection's id as `ownerId`:
the field can't become null in `v1`, and an older app shows an id it doesn't
know as someone no longer in the family.

## Events for connections

Beside the modules' [existing events](../live-updates/spec.md#what-is-live-in-each-module):

| Event | Carries | Read it at |
|---|---|---|
| `tasks.task-waiting-for-approval`, `tasks.task-approved`, `tasks.task-sent-back` | `taskId` | `/api/v1/tasks/:taskId` |
| `location.member-got-home`, `location.member-left-home`, `location.someone-home` | `memberId` | `/api/v1/integrations/home-or-away` |
| `location.everyone-out` | — | the same |

- The task events go out beside `task-done` and `task-status-changed`, which
  stay as they are, to everyone with view.
- The location ones go to connections with the ability and to webhooks, never to
  members.
- Making, changing and ending a connection sends no live event; its screens
  refetch.
