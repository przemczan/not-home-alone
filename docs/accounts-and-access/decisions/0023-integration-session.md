# 0023: An integration session has a name, its own permissions and a token

When integrations are built, an admin makes an integration session with a
name, its own permission per module and a token shown once. It sees shared
items only. This is the shape a later build follows; nothing is built now.

- **Status:** Amended by [0031](0031-connections.md) (it only reads, plus three abilities; routes are closed to it unless opened; a member's assistant is a second kind), 2026-12-26. Agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).

## Context

Home Assistant, later, would use the REST API and `/api/v1/events` with an
integration session an admin makes
([architecture 0018](../../architecture/decisions/0018-webhooks-and-home-assistant-later.md)).
Sessions are server-side, as a cookie or a bearer token
([architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md)).

## Decision

- **Who makes it:** an admin, in Settings › Integrations, giving it a name
  such as "Home Assistant".
- **What it may reach:** its own permission per module (edit, view or none),
  by default view. It never gets edit on chat, so it never posts as the
  family.
- It sees **shared items only**, never private ones, and never reaches
  account or admin routes.
- **Its token:** long-lived, shown once when made, stored hashed.
- **Revoking:** any admin revokes it at once.
- Making and revoking it are in the [audit log](0015-audit-log.md).

> Write it as the shape a later build must follow, not something to build
> now. It needs no screens in this Initiative. (the answerer)

## Reasons

- An integration is not a person. Narrow permissions of its own keep a
  leaked token from reading private items or running admin actions.
- The same permission rule as members, so routes need no new access check.

## Alternatives rejected

- **A token acting as the admin who made it:** a leaked token would carry
  every admin power and the admin's private items.
- **Leave it undefined until Home Assistant is built:** the session model is
  hard to change later (architecture 0018).
