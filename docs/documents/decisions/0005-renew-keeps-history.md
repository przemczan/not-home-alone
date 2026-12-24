# 0005: Renew takes a new date and new files, and keeps the old ones

Renewing a document replaces its date and files, and keeps the old ones as an
earlier version that opens like the current one.

- **Status:** Renew, and keeping the old date and file as history, agreed with the user, 2026-12-22, in the Initiative [Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3). The rest settled, 2026-12-24, in [Documents: spec, decisions and build plan](/tasks/346abb24-3ffa-4d9b-bfd2-5b4dd11322b2), and not yet confirmed by the user.

## Context

Insurance, inspections and passports come back every year or few. The old
paper still matters, for a claim or a tax return.

## Decision

- Renew needs a **new date**, later than the current one, and **1 to 10 new
  files**.
- The old date and files become an **earlier version**, with who renewed it
  and when. The title, category, note, sharing and reminder choices stay.
- History has no limit, is read-only, and is seen by whoever sees the
  document.
- **Editing isn't renewing:** it corrects the current date or files and keeps
  nothing.
- A save or a Renew from an older version of the document is refused, as for
  notes ([notes 0003](../../notes/decisions/0003-version-check-on-save.md)).

## Reasons

- One document per policy keeps the list short, with its past inside it.
- A few files a year stay small, so no limit has to throw one away.
- The version check stops two members from both renewing after one reminder.

## Alternatives rejected

- **A new document for each renewal:** the list fills with expired ones, and
  sharing and reminders are set again each time.
- **A version for every edit:** corrections would bury the real papers.
- **Renew without a file:** the old file would stand for a period it doesn't
  cover. Changing the date alone is an edit.
- **Deleting one earlier version, now:** left for later; deleting the document
  removes them all.
