# 0005: The calendar module is called "Calendar"; its items are events

The module the docs called "events" is named **Calendar**; an item on it
stays an **event**.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

The glossary named the module "Events" ([spec](../spec.md#glossary)), and the
docs have an `events` domain. familyhub.pl and every app compared call it a
calendar ([calendar note](../research/familyhub-calendar.md),
[comparison](../research/other-apps-comparison.md#feature-by-app)). The UI is
the source of terms ([docs index](../../README.md#how-these-docs-are-laid-out)).

## Decision

- The module is the **Calendar**, in the UI, the docs, the API and the code.
- A thing on it is an **event**.
- The `docs/events/` domain is renamed to `docs/calendar/` in a follow-up Task;
  until then it holds the Calendar module.

## Reasons

- Members look for a calendar; "Events" is the name of the item, not of the
  place they open.
- One name in the UI and the code keeps the language single.

## Alternatives rejected

- **Events, as the docs said:** a name no family app uses for this module.
