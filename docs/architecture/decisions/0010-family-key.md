# 0010: A family_id on every module table, filtered by the repositories

Every module table has a non-null `family_id`, the request context carries the
signed-in member's family, and repositories always filter by it.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

An instance serves one family now, but every piece of data is keyed by family
so several can come later ([product 0001](../../product/decisions/0001-one-family-per-instance.md)).

## Decision

- A `families` table; the instance holds one row now.
- Every module table has `family_id`, non-null, a foreign key to `families`.
- Composite indexes start with `family_id`.
- The request context carries the family of the signed-in member; a module's
  SQLite adapters take it and filter every query by it. No query reads across
  families.

## Reasons

- One column and one filter in the adapter layer are cheap now; moving
  existing data into families later is not.
- Indexes led by `family_id` stay right when a second family arrives.

## Alternatives rejected

- **A separate SQLite file per family later, no column now:** every module
  and backup would change when the second family comes.
