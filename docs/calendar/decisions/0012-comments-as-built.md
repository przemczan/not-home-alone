# 0012: Comments as built

How the calendar's comments with @mentions were built: where a comment
attaches, how the API picks it, the comment code copied into the module, the
`calendar.mentioned` notification and the web section shared with Tasks.

- **Status:** agreed, 2026-12-14, in the Calendar comments with @mentions task.

## Context

[0006](0006-edit-and-delete.md) lets a member with view comment and says who
deletes a comment. [tasks 0009](../../tasks/decisions/0009-tasks-core-as-built.md)
built comments for tasks, with the rule that a comment stays on the copy it
was written on. [0008](0008-events-core-as-built.md) gives the series row, the
changed occurrence's own row and the occurrence key.
[design-system 0014](../../design-system/decisions/0014-comments-and-mentions.md)
gives the plain text, the `<@memberId>` token and the components.

## Decision

**Attach to the opened row.** A comment belongs to one `calendar_events` row:
the series row (or a single event), or a changed occurrence's own row.

- A plain occurrence shows its series' comments; a changed occurrence starts
  with none.
- "This and following" makes a new series row, so old comments stay on the
  ended part; a changed occurrence moved into the new series keeps its own.
- A dropped or deleted changed occurrence loses its comments, as does a
  deleted series. The table `calendar_event_comments` has `event_id` →
  `calendar_events` on delete cascade, so none of these needs code.
- Profile birthdays are virtual and take no comments; a hand-made Birthday
  event is a normal event.

**Why.** It matches Tasks' "a comment stays on the copy it was written on",
and no occurrence key has to be kept in step through edits, moves and splits.

**Routes.** `GET` and `POST /api/v1/calendar/events/:eventId/comments` take an
optional `?occurrence=<key>`. For that key the server uses the changed
occurrence's own row, otherwise the event or series; with no key it uses the
first occurrence, as the event page does. `DELETE .../comments/:commentId`
takes no key: the comment must belong to the event or series or one of its
changed occurrences. A comment answers `eventId` (the series id) and
`occurrence` (the changed occurrence's key, or null).

The plan had the web send the changed occurrence's row id. `getCalendarEvent`
exposes only the series id, so the occurrence key is passed instead, as
`my-reminders` does ([0011](0011-reminders-as-built.md)).

**Who may.** Listing and adding need view and that the member sees the event;
another member's private event answers 404 on every comment route, for
Parents and admins too. Deleting is for the author, a Parent or an admin;
anyone else gets 403. Comments can't be edited. The body is plain text,
1-2000 characters once trimmed; a mention of an id that isn't a family member
answers 422 `unknown-mention` and saves nothing.

**Notification** `calendar.mentioned`, "you were @mentioned in a comment":
item = the comment's id; params `authorName` and `eventTitle`, never the
comment's text; link `/calendar/events/{eventId}?at=<key>`, the changed
occurrence's key or the series' next occurrence (not changed apart) when
sent. It goes to each mentioned member who can see the event, never the
author. `itemVisibleTo` is the event's visibility. It is withdrawn when the
comment is deleted, including when its event, series or changed occurrence is
deleted or a removed member's private events go. English and Polish texts;
the setting shows with the calendar's other notification types.

**Live.** `calendar.comment-added` and `calendar.comment-deleted`, payload
`{ eventId, commentId }`; a private event's reach its owner only, others the
family.

**The code is copied.** The comment domain, repository and services are
copied into `modules/calendar` rather than shared: modules don't depend on
each other ([modules 0007](../../modules/decisions/0007-no-module-dependencies.md)).

**On the web.** The comments section (the design system's `CommentList` and
`MentionInput`) moved to `apps/web/src/shell/comments/comments-section.tsx`
so Tasks and Calendar share it; Tasks' `TaskComments` is a thin wrapper. The
generic strings moved from tasks.json `comments.*` to common.json
`comments.*`. On the event page the section is under the details; mention
candidates are the calendar's participants without the author, and a private
event has none.

## Consequences

- A comment written on a series is seen on every plain occurrence, and not on
  a changed one.
- Editing an occurrence apart hides the series' comments on it; they stay on
  the series.
- The comment code exists twice, in Tasks and Calendar, and is kept alike by
  hand.

## Alternatives rejected

- **A comment per occurrence key:** the key moves with edits and splits, and
  the comments would need re-keying each time.
- **Sending the changed occurrence's row id from the web:** the event answer
  has only the series id.
- **A comments module both import:** modules don't depend on each other.
