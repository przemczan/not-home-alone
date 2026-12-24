# 0017: Parents start with edit everywhere; a Child with view on tasks and the calendar

A Parent starts with edit on all five modules. A Child starts with edit on
the shopping list, notes and chat, and view on tasks and the calendar.

- **Status:** Amended 2026-12-24 (Documents added; see [Amendment](#amendment-2026-12-24-documents)). Agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).

## Context

Each module declares a default permission per role, and admins change it per
member ([modules 0010](../../modules/decisions/0010-permissions-and-role-defaults.md),
[0009](0009-roles.md)). The module Grillings set what each action needs:
making a note or posting in chat needs edit. With view, a member marks
their own or an "anyone" task done and comments
([tasks 0008](../../tasks/decisions/0008-edit-and-delete.md)), and comments
on and sets reminders for events
([calendar 0006](../../calendar/decisions/0006-edit-and-delete.md)). Edit on
a shared task or event lets a member change anyone's.

## Decision

| Role | Shopping list | Notes | Chat | Tasks | Calendar |
|---|---|---|---|---|---|
| Parent | edit | edit | edit | edit | edit |
| Child | edit | edit | edit | view | view |

- Each module states its own row in its spec; the table above is the summary.
- A Parent changes a Child's permissions and an admin changes anyone's
  ([0012](0012-parent-manages-child.md)), for example raising a teenager to
  edit on tasks or lowering a young child to view on chat.

## Reasons

- Parents run the family's lists, chores and plans.
- A Child adding to the shopping list, keeping notes and chatting is the
  point of having an account. Making even a private note, or posting in chat,
  needs edit.
- With view on tasks a Child still does their chores. They can't move a
  chore's due date or give it to a sibling.
- With view on the calendar a Child can't move a Parent's event. A Parent
  adds the Child's events, or raises the Child to edit.

## Alternatives rejected

- **View for a Parent on tasks and the calendar:** a Parent who can't give
  chores or add events is the exception, set per member.
- **View for a Child on the shopping list, notes and chat:** no notes of
  their own and no chat, for every Child by default.
- **Edit for a Child on tasks or the calendar:** lets a Child change any
  shared task or event, a Parent's included.

## Amendment 2026-12-24: Documents

[Documents](../../documents/spec.md) joined the modules
([product 0017](../../product/decisions/0017-documents-module.md)). Its
defaults were agreed with the user in the Initiative [Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3):

| Role | Documents |
|---|---|
| Parent | edit |
| Child | view |

A Child opens the documents shared with them and adds none. A Parent or an
admin raises a Child to edit; the Child's private documents are then their
own, which no Parent sees.
