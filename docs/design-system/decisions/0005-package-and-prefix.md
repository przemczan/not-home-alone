# 0005: A one-time copy as @nothomealone/design-system, prefix nha-

not-unreachable's design system package is copied once into NotHomeAlone and
never synced. Its `nu-` prefix becomes `nha-`, and the brand check looks for
not-unreachable's and NotNullSoft's names.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).

## Context

not-unreachable copied NotNullSoft Admin's system once and renamed it. The
rebrand touched only the brand folder, the README, token comments, the
prefix and the brand check
([inventory](../research/not-unreachable-design-system.md#branding-seam)).
NotHomeAlone's workspace has `packages/*` and the `@nothomealone/` scope
([architecture 0011](../../architecture/decisions/0011-checks-and-tooling.md)).

## Decision

- **Copy once** not-unreachable's `packages/design-system` into
  `packages/design-system`, named **`@nothomealone/design-system`**. It is
  never synced again, and later changes are NotHomeAlone's own.
- **Prefix `nha-`:** lint rules (`nha-design-system/*`), custom properties
  (`--nha-*`) and the theme key (`nha-theme`).
- **Brand check:** `scripts/check-brand.ts` fails on not-unreachable's and
  NotNullSoft's names under `apps/`, `packages/` and `deploy/`.
- The brand folder (`src/brand/`) gets NotHomeAlone's name now and its logo
  from the logo Prototype.
- What is renamed is listed in the [spec](../spec.md#package).

## Reasons

- It is the path not-unreachable itself took, so it is proven.
- The family app will move away from its source (touch sizes, member colours,
  calendar), so a dependency would keep pulling it back.
- `nha-` matches the app's initials and clashes with no HTML or CSS name.

## Alternatives rejected

- **Prefix `nh-`:** shorter, but less clearly the app's.
- **Depend on not-unreachable's package and override the brand:** ties two
  products' release cycles together and fights every family change.
