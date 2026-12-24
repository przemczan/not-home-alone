# 0002: Edit changes and renews a document; its owner decides who sees it and who is reminded

A member with edit who can see a document changes and renews it. Who sees it
and its reminders are the owner's. Deleting follows the default rule.

- **Status:** settled, 2026-12-24, in [Documents: spec, decisions and build plan](/tasks/346abb24-3ffa-4d9b-bfd2-5b4dd11322b2), which asked for it to be settled in the spec. Not yet confirmed by the user.

## Context

By default every change to a shared item needs edit, and only its owner, a
Parent or an admin deletes it
([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md)). A
module states where it departs from that.

## Decision

- **Edit** on Documents, for a document the member can see: change the title,
  category, note, date and files, and renew it.
- **The owner only** (a departure): change who sees it, its reminders and who
  is reminded. The owner needs edit too.
- **Delete:** the owner, a Parent or an admin, with edit, and only a document
  they can see.

## Reasons

- Whoever took the car to its inspection should be able to add the new paper.
- The owner shared the document with these people; someone else widening that
  would break the promise. Being reminded is part of the same trust.
- Changes to the content show to everyone, and Renew keeps the old files.

## Alternatives rejected

- **Chosen members only read:** the owner would have to do every renewal.
- **Only the owner deletes:** safer against a mistake, but differs from every
  other module for no reason special to documents. The app asks first.
