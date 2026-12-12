# 0006: The calendar's departures from the default edit and delete

With view, a member may comment, set their own reminders and send an event to
chat. Events may be private, as tasks; no sharing with chosen members.

- **Status:** agreed, 2026-12-12, in [Grilling: calendar details](/tasks/37fe0ed1-ba53-4a7e-8a19-9cd7fa435b68).

## Context

By default every change to a shared item needs edit, and deleting it is for
its owner, a Parent or an admin; a module states where it departs from this
and whether it shares with chosen members
([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md),
[accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
Tasks are shared unless their owner makes one private, one way
([tasks 0007](../../tasks/decisions/0007-private-tasks.md)). Surprise events,
hidden from chosen members, are Later
([product 0010](../../product/decisions/0010-calendar-scope.md)).

## Decision

**Default kept**

- Making, editing (one occurrence, this and the following ones, or the
  series), choosing who takes part, and moving an event need edit.
- Deleting an event is for its owner, a Parent or an admin. The owner is the
  member who made it.

**Departures, with view**

- Commenting. A comment is deleted by its author, a Parent or an admin.
- Setting one's own reminders ([0005](0005-reminders.md)).
- Sending an event to chat.

**Taking part**

- Only members with view or edit on the calendar can take part.
- Taking part is a list of members, not a permission: it changes who sees
  the event under "Only events I take part in" ([0002](0002-ical-feed.md))
  and who gets the default reminder, never who may edit it.

**Private events**, as tasks 0007

- The owner may make an event private: only they see it, never a Parent or
  an admin, and nobody else takes part.
- The owner may share a private event later; a shared event stays shared.
- **No sharing with chosen members** now; surprise events stay Later.

> The owner is whoever made the event. Taking part is a list of members, not a
> permission: it changes who sees the event in "Only events I take part in"
> and who gets the default reminder, never who may edit it. (the answerer)

## Reasons

- Matches tasks and the shopping list.
- A Child with view sees, comments and sets their own reminders, without
  changing the family's plans.
- Who sees what stays simple until surprise events add hiding from chosen
  members.

## Alternatives rejected

- **A member taking part edits with view only:** taking part would become a
  second permission, and a Child could move a family event.
- **Sharing with chosen members, or "Parents only", now:** a sharing screen
  before surprise events show it is needed.
