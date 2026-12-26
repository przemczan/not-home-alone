# 0018: Nothing goes to an outside service unless the family turns it on

The family's data stays on its server until the family itself connects
something: an assistant, Home Assistant, a webhook or an AI provider. This
replaces "nothing sends the family's data to an outside service, so AI is out".

- **Status:** agreed, 2026-12-26, with the user, in the Initiative [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1). Amends [0009](0009-tasks-scope.md), [0010](0010-calendar-scope.md), [0013](0013-accounts-modules-platform-candidates.md) and [0015](0015-familyhub-as-the-model.md).

## Context

Tasks and Calendar left out familyhub.pl's "Plan with AI", as it sends the
family's plans to an AI service. Webhooks and Home Assistant were for later.
Families now want to use their own assistant and home automation with
NotHomeAlone, and a local model can answer without anything leaving the home.

## Decision

- **Off unless the family turns it on.** A new or updated instance has nothing
  connected.
- An admin decides for the family, and sees and ends every connection. Each
  member decides about their own assistant and whether they show as home.
- Before something is turned on, the screen says what is sent and to whom.
- Chat, Documents and Location start off for assistants and AI. No connection
  ever gets a member's position.
- An AI feature suggests; a member confirms.
- **"Plan with AI" itself stays unbuilt.** Privacy no longer rules it out, but
  it would need a decision of its own. "Just say it" is the first AI feature.

How it works is in [Integrations](../../integrations/README.md).

## Reasons

- It is the family's data, so it is the family's choice.
- With nothing connected, the promise is the one there was before.

## Alternatives rejected

- **Keep AI and connections out:** families would copy their data over by hand.
- **Only local models:** most families don't run one, and Home Assistant and
  assistants raise the same question.
- **On by default, with a way out:** breaks the promise for whoever doesn't look.
