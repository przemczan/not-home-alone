# 0006: Webhooks carry ids, are written with the change, and retried for two days

A webhook event is written in the same transaction as its change, signed in the
Standard Webhooks form and tried 8 times in about 45 hours. Addresses in the
home network are allowed when the admin says so for that webhook.

- **Status:** settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7), on what the user agreed in the Initiative [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1). **Built on the server; the screens aren't yet.** It builds on [architecture 0018](../../architecture/decisions/0018-webhooks-and-home-assistant-later.md).

## Context

- Architecture 0018 set the module, the durable outbox, HMAC and ids only.
- Live events go out from memory after the commit, so a crash loses them.
- Many receivers, Home Assistant among them, are in the home network. Outgoing
  requests refuse private addresses except hosts listed in an environment
  variable ([calendar 0014](../../calendar/decisions/0014-outside-calendars.md)).

## Decision

The rules are in [webhooks.md](../webhooks.md). In short:

- **Ids only stays.** The body adds the path to read the item at, for a receiver
  with an integration session's token.
- **Standard Webhooks** for the headers and the signature.
- **The outbox** is filled through one platform call that a module makes inside
  its transaction, which also publishes the live event after the commit.
- **Home network:** a tick per webhook, never loopback. No redirects.
- Home or away events are given up after 10 minutes.

## Reasons

- A copy of the item in the body would leave the family for good, and skip the
  receiver's permissions.
- A known form means ready libraries, and a signature that covers time and id.
- One call for both keeps the socket and the webhooks from telling different
  stories.
- A tick by a signed-in admin is a clear choice; a variable needs a terminal.
  Loopback is where a proxy's own admin address listens.

## Alternatives rejected

- **Listening to the live events:** loses what happens just before a crash.
- **Titles in the body, as an option:** can come later if ids prove too little.
- **Our own signature form:** every receiver would have to write the check.
- **Retrying for ever:** the outbox would grow without end.
- **Refusing the home network:** leaves out most families' receivers.
