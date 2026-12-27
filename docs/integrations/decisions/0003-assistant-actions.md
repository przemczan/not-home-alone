# 0003: Fourteen actions, none of which deletes; outside text is marked and off

The MCP server offers 14 actions across the modules. They find, read, add and
change, and never delete. Text from outside is limited in what it can cause
first, and marked second.

- **Status:** settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7), on what the user agreed in the Initiative [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1). **Built.** The points marked "product choice" were accepted by the CTO in the user's place, and the user can still change them ([list](../spec.md#product-choices)).

## Context

- Agreed with the user: a dozen or so actions, and an assistant never deletes.
- MCP's labels for actions are hints a client may ignore, and Claude may run
  actions without asking ([research](../research/mcp-and-claude.md)).
- An outside calendar's text is a stranger's
  ([calendar 0014](../../calendar/decisions/0014-outside-calendars.md)).

## Decision

- The actions and their limits are in
  [assistants.md › Actions](../assistants.md#actions); each module brings its
  own.
- What amounts to deleting is left out too: cancelling, ending a repeat,
  clearing, archiving.
- An assistant doesn't approve chores or give points, even for a Parent.
- With Chat ticked it reads General and family rooms only (product choice). With
  Location ticked it finds places by name, and nobody's whereabouts
  (product choice).
- A message another module posts to General, such as Location's check-in, stays
  out of what an assistant finds and reads, whichever modules are ticked: it is
  that module's data shown in chat. The message keeps the posting module's key
  ([chat 0017](../../chat/decisions/0017-messages-another-module-posts.md)). An
  assistant can still read what members type about where they are.
- Outside calendars need a tick of their own, off to start (product choice).
  [Text from outside](../assistants.md#text-from-outside) says how it is marked.

## Reasons

- Few, clear actions work better for an assistant than one per route.
- A direct message was written to one person, who alone would be deciding for
  both.
- Members who share their position agreed to share it with the family, not with
  an assistant's maker.
- No marking stops every planted instruction, so the limits must hold without it.

## Alternatives rejected

- **An action for every route:** over a hundred, some of which delete.
- **Reading only:** the user wants to add things.
- **Leaving outside calendars out entirely:** "what's on today" would miss
  school.
- **Filtering suspicious text:** misses some, and damages honest text.
