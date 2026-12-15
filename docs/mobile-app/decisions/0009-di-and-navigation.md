# 0009: Koin for dependency injection, Navigation Compose for navigation

Dependencies are wired with Koin and its compiler plugin, and screens are
navigated with Compose Multiplatform's Navigation Compose and type-safe routes.
Both live in `commonMain`.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb).

## Context

The server wires its ports in plain code in a composition root
([architecture 0004](../../architecture/decisions/0004-module-layers.md)).
On KMP, Koin 4.2 is the most used and documented option, with a compiler
plugin for compile-time checks; Metro is compile-time safe but mostly one
maintainer's and tied to each Kotlin compiler release; kotlin-inject has had
no 2026 release. For navigation, Navigation Compose is stable on Compose
Multiplatform with `@Serializable` routes; Navigation 3 is on Compose
Multiplatform but its stable label there isn't confirmed; Decompose has one
maintainer and more boilerplate; Voyager has had no release since October
2024 ([kmp-stack.md](../research/kmp-stack.md#navigation),
[dependency injection](../research/kmp-stack.md#dependency-injection)).

## Decision

- **DI: Koin 4.2.x** with the Koin compiler plugin (not the deprecated KSP
  processor), and `koin-compose-viewmodel`.
  - One Koin module per feature module of the app (shopping list, chat…),
    mirroring the server's [modules](../../modules/spec.md), and one for the
    platform (API client, socket, `SecureStore`, database).
  - Platform implementations are bound in `androidMain` (and later
    `iosMain`); flavor-specific ones in `androidApp`'s flavor source sets
    ([0011](0011-play-and-fdroid-flavors.md)).
  - A unit test calls Koin's `verify()` on every module, so a missing
    binding fails in `mobile:check`, not on a phone.
- **Navigation: Navigation Compose** (`org.jetbrains.androidx.navigation`),
  with `@Serializable` routes.
  - One nav graph per feature module, joined by the app's root graph, so a
    module switched off ([modules](../../modules/README.md)) drops its
    graph and its tab.
  - The bottom bar follows
    [design-system 0008](../../design-system/decisions/0008-phone-navigation.md);
    each tab keeps its own back stack.
  - Screen state is a `ViewModel` per screen from
    `androidx.lifecycle` multiplatform.
- **Navigation 3** may replace Navigation Compose by a later ADR, once its
  multiplatform artifact is stable.

## Reasons

- Koin is the simplest to read and debug and has Compose and `ViewModel`
  support; its compiler plugin plus `verify()` catches what a runtime locator
  would otherwise find on a phone.
- Navigation Compose is stable on every target, maintained by Google and
  JetBrains, and its type-safe routes need no string paths.
- Per-module graphs and DI modules match how the product switches modules on
  and off.

## Alternatives rejected

- **Metro:** compile-time safe and fast, but one maintainer and tied to each
  Kotlin compiler release, which already holds Kotlin back.
- **kotlin-inject:** no 2026 release.
- **Plain constructor wiring, as on the server:** fine for ports, but
  `ViewModel`s per screen and per back stack entry need the scoping a DI
  library gives.
- **Navigation 3 now:** its multiplatform stability isn't confirmed.
- **Decompose:** one maintainer and more boilerplate for the same result.
- **Voyager:** no release in over two years.
