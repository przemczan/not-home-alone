# 0009: Fixed roles Parent and Child, with an admin mark

Every member is a Parent or a Child; any Parent may also be marked admin. Each
member's module permissions start from their role's defaults.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

familyhub.pl has Admin, Parent, Teen and Child, plus permissions per member
([overview](../../product/research/familyhub-overview.md)). A permission per
module (edit, view or none) is decided
([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)),
and the app's words are a family's while flatmates may use it
([product 0002](../../product/decisions/0002-audience.md)). A parent approves
chores ([product 0009](../../product/decisions/0009-tasks-scope.md)).

## Decision

- Two fixed **roles**: **Parent** and **Child**. The instance can't define
  others. A flatmate or a grandparent is a Parent.
- **Admin** is a mark any Parent may hold, not a role
  ([0010](0010-several-admins.md)).
- Each member has a **module permission** (edit, view or none) per module,
  starting from their role's defaults and changeable per member
  ([0011](0011-permissions-and-item-ownership.md)).
- What only a Parent or an admin may do beyond module permissions, such as
  approving chores and managing Children, is in the spec's
  [permission table](../spec.md#roles-and-permissions).

## Reasons

- Two roles cover a family, and the family words fit product 0002.
- Per-member module permissions already make a "teen" or a "guest" without
  more roles.

## Alternatives rejected

- **Admin, Parent, Teen, Child, as familyhub.pl:** Teen differs from Child
  only in permissions, which module permissions already cover.
- **Roles defined per instance:** a role editor a family rarely needs.
