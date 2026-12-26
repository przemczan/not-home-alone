# 0031: Connections: the integration session narrowed, and a member's assistant

An integration session only reads, plus three abilities an admin turns on. A
second kind of connection, a member's assistant, acts as that member and signs
in with OAuth.

- **Status:** settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7). Amends [0023](0023-integration-session.md). The integration session is built on the server and in the web app's Settings › Integrations; the assistant's sign-in is built on the server; its actions and the other screens are **designed, not built yet.** Some of it holds once the user approves the screen design ([to confirm](../../integrations/spec.md#to-confirm)).

## Context

- [0023](0023-integration-session.md) gave an integration session edit, view or
  none per module, and expected routes to need no new check.
- The user agreed that Home Assistant sends notifications and creates tasks
  under its own name, and that a member's assistant acts as that member.

## Decision

**What stays from 0023:** an admin makes it with a name; it sees shared items
only and never reaches account or admin routes; its token is shown once and
stored hashed; any admin ends it; making and ending it are in the audit log.

**What changes for an integration session**
([integrations 0004](../../integrations/decisions/0004-what-an-integration-session-may-do.md)):

- View or none, never edit, and only for Calendar, Shopping list and Tasks.
- Three abilities, off by default: send notifications, create tasks, know who is
  home.
- A route refuses it unless the route table opens it.
- **New token** replaces its token and keeps the connection.
- It stays when the admin who made it is removed, as it is the family's.

**A member's assistant**
([integrations 0001](../../integrations/decisions/0001-connections-and-who-allows-them.md),
[0002](../../integrations/decisions/0002-assistant-sign-in.md)):

- An admin allows assistants first; then a Parent or an admin connects their
  own. A Child can't.
- It has the member's own permissions, in the modules they ticked, so it sees
  their private items there too. It never deletes.
- Its tokens come from the server's own OAuth sign-in, work only for `/mcp`, and
  end with the member, or when all their sessions are ended for safety.

## Reasons

- 0023's "routes need no new access check" doesn't hold: many routes ask only
  for a member, and edit on Tasks would allow far more than adding one.
- A member's assistant needs a member's view to be of use; a home's automation
  doesn't.

## Alternatives rejected

- **One kind for both:** an assistant couldn't see its member's private notes,
  or Home Assistant would act as a person.
- **Ending an integration session with its admin:** the home's automations would
  stop because someone left.
