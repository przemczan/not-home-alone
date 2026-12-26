# 0002: An assistant signs in with OAuth on the server itself

NotHomeAlone is its own OAuth server for assistants: the member signs in as
always and allows the assistant. Its tokens are short, replaced at each
renewal, and work only for the MCP server.

- **Status:** settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7), on what the user agreed in the Initiative [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1). The server's side is built; the page that connects one is **designed, not built yet.**

## Context

From [the official docs](../research/mcp-and-claude.md):

- Claude needs OAuth for each member to be themselves, with PKCE S256 and the
  metadata at `/.well-known`. It registers by a client metadata document or
  dynamically.
- MCP deprecates dynamic registration but keeps it. Public clients' refresh
  tokens must be replaced at each use, and access tokens should be short. No
  exact lifetimes are given.
- The official TypeScript SDK has only the side that checks tokens; its own
  sign-in server is deprecated.
- The Android app's sign-in already has a consent page, PKCE and single-use
  codes ([accounts 0016](../../accounts-and-access/decisions/0016-mobile-app-sign-in.md)).

## Decision

- The sign-in server is part of Accounts, modelled on the Android app's, with
  the rules in [assistants.md › Signing in](../assistants.md#signing-in).
- Both ways to register, client metadata documents preferred.
- An access token lasts an hour. A connection ends after 90 days without use
  and has no other end, unlike a session's 180 days
  ([accounts 0008](../../accounts-and-access/decisions/0008-session-lifetimes.md)).
- A token is bound to `/mcp`, never the REST API, so every limit on an assistant
  is in one place: its actions.
- Modules are ticked on our page, not asked for as OAuth scopes.

## Reasons

- The member's own sign-in, second factor included, stays the only way in.
- Opaque tokens looked up on every call end at once; signed ones wouldn't.
- A connection is narrower than a session, listed, and ended in one tap, so
  signing in again twice a year adds little.

## Alternatives rejected

- **A token to paste, as for Home Assistant:** Claude on the web shares a pasted
  key across everyone on a team, and a token that acts as a member shouldn't be
  copied around.
- **A separate sign-in service:** another process on a 2 GB server, and a second
  place for accounts.
- **Client metadata documents only:** apps without one couldn't connect.
- **Letting assistants use the REST API:** it can delete.
