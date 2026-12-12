# 0011: Module permissions per member; items are private or shared

A member's permission is set per module; every item has an owner and is
private or shared. Finer sharing is each module's to decide.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

A permission per module (edit, view or none) is decided
([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).
A note is private or shared with the family
([product 0007](../../product/decisions/0007-notes-scope.md)), and whether it
can be shared with chosen members is open in [notes](../../notes/README.md).

## Decision

- **Module permission:** each member has edit, view or none per module, from
  their role's defaults ([0009](0009-roles.md)).
- **Owner:** every item belongs to the member who made it.
- **Private item:** seen only by its owner, never by a Parent or an admin.
- **Shared item:** seen by every member with view on its module, edited by
  every member with edit.
- **Deleting** another member's shared item: only its owner, a Parent or an
  admin.
- Sharing with chosen members, and what edit and delete mean for one module's
  items (such as ticking off a bought item), are each module's to decide.

## Reasons

- One simple rule across modules, which honours notes' private and shared.
- Leaves finer sharing to the modules that need it.

## Alternatives rejected

- **Access lists on every item:** a sharing screen on everything, for a
  family that mostly shares with everyone.
- **Module permissions only, no private items:** breaks private notes.
