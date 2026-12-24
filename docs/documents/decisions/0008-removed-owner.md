# 0008: Shared documents outlive their owner, and members with edit stand in for them

When a member is removed or leaves, their private documents are deleted and
the shared ones stay. Members with edit then do what only the owner could.

- **Status:** settled, 2026-12-24, in [Documents: spec, decisions and build plan](/tasks/346abb24-3ffa-4d9b-bfd2-5b4dd11322b2), which asked for it to be settled in the spec. Not yet confirmed by the user.

## Context

A removed member's private items go and their shared ones stay under their
name, marked removed
([accounts 0014](../../accounts-and-access/decisions/0014-leaving-and-removing.md),
[modules 0012](../../modules/decisions/0012-removed-member-handler.md)). For
documents that leaves two holes: nobody could change who sees one, and nobody
might be reminded ([0002](0002-edit-renew-and-delete.md)).

## Decision

- **Private documents** are deleted with their history and files.
- **Shared ones stay.** Any member with edit who can see one stands in for the
  owner: who sees it, its reminders, and deleting it. It can't be made private.
- **Reminders:** the picked members keep theirs. With nobody picked, the
  removal picks every member with edit who can see the document, or everyone
  who can see it when none has edit. A later removal does the same while the
  document has no owner.
- **A removed chosen member** leaves the list. With nobody left on it the
  document is private again, or is deleted when its owner is removed too.

## Reasons

- The family's car insurance must not go unnoticed because the one who added
  it left.
- One rule, "edit and can see it", needs no step to take a document over. A
  document only a Child with view can see waits until a Parent or an admin
  gives them edit; until then the Child is still reminded.
- A document nobody can see could never be found or deleted again.

## Alternatives rejected

- **Making a Parent the owner:** which one, and it would show them a document
  that was never shared with them.
- **Asking the leaver to hand each one over:** a member removed by an admin
  isn't there to ask.
- **Deleting everything they added:** accounts 0014 keeps what was shared.
