# 0006: Reminders at 08:00 in each reminded member's time zone, ending when they lose sight

A document reminds its owner, and the members they pick, 1 month and 1 week
before its date, at 08:00 where each of them is. A picked member who loses
sight of it is no longer picked.

- **Status:** 1 month and 1 week, changeable on the document, and who is reminded agreed with the user, 2026-12-22, in the Initiative [Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3). The rest settled, 2026-12-24, in [Documents: spec, decisions and build plan](/tasks/346abb24-3ffa-4d9b-bfd2-5b4dd11322b2), and not yet confirmed by the user.

## Context

The platform stores reminders and sends them, and checks at that moment that
the member may still see the item
([notifications 0002](../../notifications/decisions/0002-reminder-scheduling.md)).
Tasks remind at 08:00 on the member's own clock
([tasks 0012](../../tasks/decisions/0012-reminders-as-built.md)).

## Decision

- **Times** belong to the document and are the same for everyone reminded: up
  to 5 from a fixed list, or none.
- **08:00** in the member's own time zone, else the family's. It can't be
  changed.
- **Losing sight** through a change of who sees the document removes the pick,
  the stored reminders and the sent notifications, in the same transaction.
  Sharing it again doesn't restore the pick. A permission of none only pauses
  it.
- **The text** holds the title, how long is left and the date, nothing else.
- **No reminder is stored** for a moment already past.

## Reasons

- A date has no hour, so one is picked for everyone; the morning leaves the
  day to act, and matches tasks.
- A pick kept out of sight would come back later without the owner knowing.
  A permission is set by someone else, often for a while, so it only pauses.
- A notification shows on locked phones and in email.

## Alternatives rejected

- **Each member sets their own times,** as in the calendar: a second setting
  on every document. A member can still switch the type off.
- **The family's time zone for everyone:** wakes a member who is far away.
- **Leaving the title out:** "A document expires in 1 week" sends everyone to
  the app to learn which.
