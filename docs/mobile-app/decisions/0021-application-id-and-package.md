# 0021: Application ID com.notnullsoft.nothomealone, package com.nothomealone

The Android app ships as `com.notnullsoft.nothomealone` from both stores, and
its code lives in the Kotlin package `com.nothomealone`.

- **Status:** agreed, 2026-12-15, by the CTO, in [Set up apps/mobile](/tasks/0c018b58-7739-4eee-a170-a7a4405cb2a8).

## Context

Google Play and F-Droid know an app by its application ID, and neither lets
it change once the app is published: a new ID is a new app, with no update
path from the old one. The Kotlin package and the Gradle namespace (which
names `R` and `BuildConfig`) are separate from the ID since AGP 7 and can
change at any time. The publisher is NotNullSoft sp. z o.o., whose domain is
notnullsoft.com; its other app, not-astray, ships as
`com.notnullsoft.notastray` with the package `com.notastray`. The app has
`play` and `fdroid` flavors ([0011](0011-play-and-fdroid-flavors.md)).

## Decision

- **Application ID:** `com.notnullsoft.nothomealone`, the reverse DNS of the
  publisher's domain with the app's name.
- **Package and namespace:** `com.nothomealone` for the code, and
  `namespace = "com.nothomealone"` in `androidApp`; the shared modules use
  `com.nothomealone.shared` and `com.nothomealone.api`.
- **One ID for both flavors:** `play` and `fdroid` add no suffix, so a Play
  build and an F-Droid build update each other like the same app, as long
  as they are signed with the same key.
- **Debug builds:** the `debug` build type adds `.debug`
  (`com.notnullsoft.nothomealone.debug`), so a developer's build installs
  beside the released app.
- **When it becomes fixed:** at the first upload to Play or F-Droid, in the
  Release Task, where the user signs off. Until then it can still change.

## Reasons

- The publisher's own domain, as not-astray has, says who publishes the app
  and can't clash with another publisher's ID.
- A short package keeps imports readable, and keeping it apart from the ID
  means the code never has to follow a store's naming.
- One ID across flavors lets a member move between Play and F-Droid without
  losing the app's data, when both stores ship builds signed with the same
  key ([research/f-droid.md](../research/f-droid.md)).

## Alternatives rejected

- **`com.nothomealone` as the ID:** the reverse DNS of a domain the
  publisher doesn't hold.
- **An `.fdroid` suffix on the F-Droid flavor:** two apps on one phone, and
  no update path between the stores.
- **The full ID as the package:** longer imports for no gain, and the code
  would carry the publisher's name.
