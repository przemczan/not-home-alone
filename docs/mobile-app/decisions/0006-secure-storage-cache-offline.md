# 0006: The token in Keystore-protected storage, a Room cache, and the web's offline rules

The bearer token is kept encrypted by a key in the Android Keystore, behind a
`SecureStore` interface that iOS backs with the Keychain. Data the app
keeps offline lives in a Room database. The phone works offline exactly where
the web app does: the shopping list, with its outbox.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb). Signing out also switches the app lock off, by [0043](0043-app-lock.md).

## Context

A native app keeps its session's bearer token in the device's secure storage
([architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md)).
`EncryptedSharedPreferences` is deprecated; the usual replacement is a
non-exportable Keystore key protecting the data, often through Tink. Room 3 is
Google's multiplatform database, stable since July 2026; SQLDelight is the
SQL-first alternative; DataStore holds small settings
([kmp-stack.md](../research/kmp-stack.md#local-storage)). Offline, only the
shopping list works: an offline copy of the lists, and an outbox of adds,
ticks and edits sent in order on reconnect, both cleared on sign-out
([live-updates 0007](../../live-updates/decisions/0007-shopping-list-offline-queue.md),
[0008](../../live-updates/decisions/0008-shopping-list-offline-merge.md)).

## Decision

- **`SecureStore`:** a small interface in `commonMain` (get, put, remove a
  secret by name). It holds the bearer token and nothing else of the
  session.
- **On Android:** an AES-256-GCM key in the Android Keystore, in StrongBox
  where the phone has one, created non-exportable. It encrypts the values
  through Tink, stored in DataStore. The data is excluded from cloud backup
  and device transfer, so a restored phone signs in again.
- **On iOS:** the Keychain, with `AfterFirstUnlockThisDeviceOnly`
  ([0039](0039-sign-in-and-live-updates-on-ios.md)).
- **Settings:** the server's address, the theme choice and the language
  override in DataStore, unencrypted.
- **Local database:** Room 3 (`androidx.room3`) in `shared`, holding:
  - the shopping list's offline copy (the lists a member opened and their
    pinned lists) and its outbox, as live-updates 0007 lists them;
  - the tus resume state ([0005](0005-live-updates-and-uploads.md)).
- **Other modules:** online only, as on the web. While the app runs, their
  data is cached in memory by query, invalidated by live updates; nothing of
  theirs is written to disk.
- **Outbox:** each change gets an id made on the device; on reconnect the
  outbox is sent in order through the normal API routes, then the lists are
  refetched. Deleting items, clearing bought items and any change to a list
  stay online only.
- **Sign-out:** clears the token, the Room database and the in-memory cache,
  because family phones are shared.
- **Images:** Coil 3 on our Ktor client, its disk cache cleared on sign-out
  too.

## Reasons

- The token is the only secret; a hardware-held key means a copied app data
  folder doesn't hold a usable session.
- One interface per platform secret keeps `commonMain` free of Keystore and
  Keychain code, so iOS adds an `actual` and nothing else.
- The same offline scope and outbox rules as the web give a family one
  behaviour, and the server's merge already expects them.
- Room 3 is multiplatform, maintained by Google, and checks queries at compile
  time, for a database that holds only a few tables.

## Alternatives rejected

- **`EncryptedSharedPreferences`:** deprecated.
- **KSafe or another KMP secure-storage library:** one maintainer each, for
  a few dozen lines over Keystore and Tink.
- **SQLDelight:** a good fit for SQL-first code, but Room 3 is Google's
  multiplatform path and the shared tables are few.
- **Caching every module offline:**
  [product 0011](../../product/decisions/0011-across-modules.md) keeps the
  other modules online only; offline writes there would need merge rules nobody decided.
- **Keeping the offline copy after sign-out:** shared devices would show one
  member's lists to the next.
