# 0007: One AI provider, off by default, that is sent only the sentence

An admin connects one OpenAI-compatible service or Claude. "Just say it" sends
it the member's sentence, the date, the time zone and the language, and nothing
the family stored. It suggests; the member confirms.

- **Status:** settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7), on what the user agreed in the Initiative [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1). **Built.** The points marked "product choice" were accepted by the CTO in the user's place, and the user can still change them ([list](../spec.md#product-choices)). It follows [product 0018](../../product/decisions/0018-outside-services-off-until-turned-on.md).

## Context

- Agreed with the user: it suggests an event, a shopping item and a task, and
  nothing is added until the member confirms.
- Both APIs can hold an answer to a JSON schema, though small local models do it
  less well, and an answer can still be cut or refused
  ([research](../research/ai-apis.md)).
- A member writes "remind Tomek", in Polish often in another form of the name.

## Decision

The rules are in [ai-provider.md](../ai-provider.md). In short:

- One provider for the family; its key is sealed and never shown again.
- **No names of members are sent** (product choice). The server matches the names in
  the answer itself.
- OpenAI-compatible means Chat Completions with `response_format`; Claude means
  its own Messages API with `output_config.format`. The test finds what a service
  accepts.
- Plain HTTP calls through the platform's outgoing requests, with no provider's
  library.
- Children only if an admin allows it (product choice).

## Reasons

- "Only what you typed is sent" is a promise a family can check.
- Chat Completions is what every local server speaks. Anthropic advises against
  its own compatible layer for production use.
- Two small requests don't justify two libraries on a small server.

## Alternatives rejected

- **Sending the members' names:** better matching, but children's names would go
  out with every sentence. The member picks when a name is unclear.
- **Adding right away, with undo:** ruled out by the user.
- **Running a model in NotHomeAlone:** out of scope, and too big for 2 GB.
- **A provider per member:** a key each, and no single place to switch it off.
- **Retrying a failed call:** it costs money and makes the member wait.
