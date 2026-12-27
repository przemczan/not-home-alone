# 0017: Messages another module posts keep its key

A message a module posts to General as its author, such as Location's check-in,
keeps that module's key, so members' assistants never see it.

- **Status:** agreed, 2026-12-26, with the CTO, in [Assistant on the server: the MCP server and its actions](/tasks/fc3354fa-c711-49be-a914-8d1101e31779).

## Context

- [integrations 0003](../../integrations/decisions/0003-assistant-actions.md)
  decided that an assistant with Chat ticked reads General, and that it gets
  nobody's whereabouts.
- A check-in is posted to General as a message of its author
  ([modules 0019](../../modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md)).
  One away from every family place has no link, so nothing stored told it from
  a message the member typed.

## Decision

**Data model**, migration `20261226134534_chat_posted_by_module.sql`: one
nullable column on `chat_messages`, `posted_by_module`.

- It is the key of the module that posted the message, and null for a member's
  own post. It is set when posted and never changed, not even
  by an edit.
- The posting module gives its key in `FamilyPost.postedByModule`, so chat names
  no module. Only `PostToGeneral` sets it. No route takes it and no answer
  shows it.
- The assistant's search, its reading by id and the messages around another
  leave these messages out in the query, so the limits still hold. The app shows
  and finds them as before.
- The migration marks the messages in General that link to a family place, as a
  check-in at one does. That may include a place a member sent there by hand,
  which then only assistants don't see.

## Consequences

- **Known limit:** check-ins posted before the migration without a link to a
  family place stay readable to an assistant with Chat ticked.
- Any later module that posts to the family stays out of assistants' reach too.

## Alternatives rejected

- **Telling them by their link:** misses the check-ins away from a family place,
  which name a street.
- **Telling them by their text:** it is in the author's language and changes
  with the translations.
- **A yes or no instead of the key:** no smaller, and doesn't say whose message
  it is.
