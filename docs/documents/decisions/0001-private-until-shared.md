# 0001: A document is private until its owner shares it with the family or chosen members

A new document is seen by its owner alone. The owner shares it with the whole
family or with members they choose, and can make it private again.

- **Status:** who sees a document, and choosing members, agreed with the user, 2026-12-22, in the Initiative [Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3). The rest settled, 2026-12-24, in [Documents: spec, decisions and build plan](/tasks/346abb24-3ffa-4d9b-bfd2-5b4dd11322b2), and not yet confirmed by the user.

## Context

An item is private or shared with the family, and sharing with chosen members
is each module's to decide
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
Notes left it out, as a sharing screen on every note was too much
([notes 0001](../../notes/decisions/0001-private-by-default.md)).

## Decision

- **Private by default,** and never seen by a Parent or an admin.
- **The owner shares it** with the whole family or with chosen members, and
  changes that at any time, back to private too.
- **Sharing with the family** includes members who join later. Chosen members
  are a fixed list, of at least one.
- **Losing sight of a document** takes its files and history with it. A member
  whose module permission becomes none stays chosen, hidden, until it is raised.
- **Everyone who sees a document sees who else does.**

## Reasons

- Papers differ more than notes: a boiler warranty is for everyone, a medical
  result for one other person. "Private or everyone" would keep the second
  kind private, and so out of reach of the one who needs it.
- Seeing who else sees a document keeps the member who adds something to it
  from telling more people than they meant to.

## Alternatives rejected

- **Shared by default:** a passport or a medical result reaches the family
  whenever someone forgets the switch.
- **A Parent sees a Child's private documents:** breaks what private means in
  every other module.
