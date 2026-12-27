# 0004: An integration session only reads, plus three abilities

An integration session has view or none on Calendar, Shopping list and Tasks,
never edit. Sending notifications, creating tasks and knowing who is home are
abilities an admin turns on one by one. A task it makes belongs to no member.

- **Status:** settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7), on what the user agreed in the Initiative [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1). **Built.** The points marked "product choice" were accepted by the CTO in the user's place, and the user can still change them ([list](../spec.md#product-choices)). It narrows [accounts 0023](../../accounts-and-access/decisions/0023-integration-session.md).

## Context

- Accounts 0023 gave it edit, view or none per module, view by default. The user
  agreed that Home Assistant sends notifications and creates tasks, under its
  own name, and only reads the shopping lists.
- Sending a notification belongs to no module, so no module permission covers it.
- Every item's owner is a member, required by the database, and a route open to
  members would open to a connection too.

## Decision

- **View or none**, for Calendar, Shopping list and Tasks (product choice).
- **Three abilities**, off by default: send notifications, create tasks, know who
  is home. Each has its own route and limits
  ([home-assistant.md](../home-assistant.md)).
- **Closed by default:** a route refuses a connection unless the route table
  opens it.
- **A task it makes** has the connection as its owner, in a column of its own. A
  Parent or an admin deletes it.
- In `v1`, `ownerId` answers the connection's id for such a task
  ([api.md](../api.md#made-through-in-answers)).

## Reasons

- Edit on Tasks would also mean changing, marking done and giving points.
- Only one table has to allow an item without a member.
- A new route can't open to connections by being forgotten.

## Alternatives rejected

- **Edit on Tasks:** see above.
- **Owned by the admin who made the connection:** it would look as if they made
  it, which the user ruled out, and removing them would change it.
- **A hidden member for each connection:** it would turn up wherever members are
  listed, counted, given tasks or have a role.
- **Every module offered, view by default:** Home Assistant needs three; a
  module joins by opening its routes.
