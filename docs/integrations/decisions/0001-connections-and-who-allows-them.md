# 0001: An admin allows assistants before a member connects one; a Child can't

A member's assistant acts as that member, but reads and changes what the whole
family shares. So an admin turns assistants on for the family first and picks
the modules they may use, then each Parent connects their own.

- **Status:** settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7), on what the user agreed in the Initiative [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1). **Built.** The points marked "product choice" were accepted by the CTO in the user's place, and the user can still change them ([list](../spec.md#product-choices)).

## Context

- Agreed with the user: an assistant acts as the member who connected it, only
  in the modules they ticked, and never deletes. Chat, Documents and Location
  start off.
- What an assistant reads goes to its maker, other members' shared items
  included.
- A Parent runs a Child's account
  ([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)).

## Decision

- **"Members can connect an assistant"** is off until an admin turns it on
  (product choice). The admin also picks which modules may be offered; the
  member ticks among those.
- **A Child can't connect one** (product choice). A member who becomes a Child loses
  theirs.
- An admin sees and ends every assistant, but not what it did or read.
- Everything else that is connected, an integration session, a webhook or the AI
  provider, is an admin's.
- One list, Settings › Integrations, holds them all. A member's own are also in
  their account.

## Reasons

- One member's choice would otherwise send the others' items to a company they
  didn't choose.
- One switch per family is less to run than asking about each assistant.
- An assistant acts without being watched, and its maker may set a minimum age.

## Alternatives rejected

- **Any member connects one without asking:** fair for private items, not for
  shared ones.
- **An admin approves each assistant:** more steps for the same protection, as
  the admin can end any of them.
- **A Parent allows it per Child:** can come later; nobody has asked for it.
