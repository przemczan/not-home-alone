# 0015: A module route may be opened by a secret in its link

A module route may have the access level `secret-link`: a GET answered with no
session to whoever holds the secret in its path. The route checks the secret
itself.

- **Status:** agreed, 2026-12-14, in the Calendar iCal feed task.

## Context

Module routes had two access levels, `view` and `edit`, both for a signed-in
member ([0013](0013-module-contract-as-built.md)). The calendar's iCal feed is
read by a phone's calendar app that has no session: the secret in its link is
the only key ([calendar 0003](../../calendar/decisions/0003-feed-secret-link.md)).
The route gate had no way to let such a request through.

## Decision

- **A third access level, `secret-link`,** next to `view` and `edit` in
  `moduleAccessLevels` (`packages/contracts/src/route.ts`).
- **Only for a GET** (Fastify's HEAD comes with it). A module route with
  `secret-link` and any other method throws when the registry checks the
  definition at start-up, and again when the route is registered. A secret in
  a link can read and never change anything: it fails closed.
- **The gate** (`ModuleRouteGuard`) checks the switch first: a module that is
  off answers 404 `module-switched-off`, as for every other route. Then it
  lets the request through, signed in or not, with no sign-in, password-change
  or permission check.
- **The handler gets no caller.** The platform passes it a context with
  `caller` null, even when the request came with a session cookie, so nothing
  downstream treats the request as signed in. The handler checks the secret,
  and the member's permission, itself.
- **Its own rate limit.** The global per-IP limit on `/api/v1`
  ([accounts 0019](../../accounts-and-access/decisions/0019-sign-in-rate-limits.md))
  is only a floor. A module that uses `secret-link` brings its own limits for
  guessing and for use; the calendar's are in
  [calendar 0013](../../calendar/decisions/0013-ical-feed-as-built.md).
- **Ending the secret on lost access** is the module's job, through the
  `accessLost` hook ([0014](0014-member-change-hooks.md)).

The calendar's feed is the only `secret-link` route
([calendar 0003](../../calendar/decisions/0003-feed-secret-link.md)).

## Reasons

- The switch check stays in the one gate, so a module that is off answers the
  same for everyone, secret or not
  ([0003](0003-switching-at-run-time.md)).
- With `caller` null, a handler can't take a stray session for the secret's
  holder; the secret decides alone who is asking.
- Refusing every method but GET at registration means no module can open a
  write with a link by a slip.

## Alternatives rejected

- **A public route in the calendar's own file, outside the module gate:** it
  would skip the module switch, and the module would have to repeat the check.
- **A session cookie for feed readers:** phone calendars subscribe by address
  and can't sign in.
- **Letting any method have `secret-link`:** a leaked link could then change
  data.
