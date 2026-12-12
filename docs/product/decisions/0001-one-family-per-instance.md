# 0001: One family per instance, data keyed by family

An instance serves one family now, but every piece of data is keyed by its
family, so that an instance could hold several families later.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl is a shared service: a person may belong to several families and
picks one at sign-in ([overview](../research/familyhub-overview.md#the-family-and-account-model)).
Mealie and KitchenOwl hold several households on one self-hosted server
([comparison](../research/other-apps-comparison.md#accounts-and-access)).
A NotHomeAlone instance runs on one family's own server.

## Decision

- One instance serves one **family**. Nobody creates, picks or switches families
  in the app.
- Every piece of data a module stores belongs to a family and is keyed by it, so a later
  version can hold several families on one instance without reworking the data.
- Several families on one instance is a later feature, not planned yet.

## Reasons

- A self-hosted server belongs to one family; several families exist on
  familyhub.pl only because it serves everyone.
- Keying data by family now is cheap, and moving existing data into families
  later is not.

## Alternatives rejected

- **The instance is the family, with no family key:** simplest, but closes
  the door on several families without a data migration.
- **Several families now, a person in more than one (as familyhub.pl):** a family switcher,
  limits per family and permissions across families, for a case one family's
  server rarely has.
