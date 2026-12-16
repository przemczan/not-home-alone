# 0007: Translations converted to Compose resources, committed and checked

The app's texts come from the same JSON files as the web's, in
`packages/translations`. A Node script converts them into Compose Multiplatform
string resources, committed, and a test fails when they drift.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb); context keys, dates and plain-text plurals added 2026-12-16 in [Set up apps/mobile](/tasks/0c018b58-7739-4eee-a170-a7a4405cb2a8), as the notification texts use them.

## Context

Translations are i18next JSON, one file per language and namespace in
`packages/translations/locales/<language>/`, with plural keys `_one`, `_few`,
`_many`, `_other` and `{{name}}` interpolation; a native app is meant to
convert them at build time
([architecture 0012](../../architecture/decisions/0012-translations.md)). The
UI is in Polish and English, Polish first
([product 0003](../../product/decisions/0003-ui-languages.md)). Compose
Multiplatform resources (`composeResources/values*/strings.xml`) have strings
and plurals with the same CLDR categories, typed accessors (`Res.string.…`),
and pick the language from the system on Android and iOS.

## Decision

- **One source:** the JSON in `packages/translations` holds every text of
  both apps. Nothing in `apps/mobile` holds a text by hand.
- **Converter:** a script in `packages/translations`, run as
  `pnpm translations:mobile`, writes
  `apps/mobile/shared/src/commonMain/composeResources/values/strings.xml`
  (English, the default) and `values-pl/strings.xml`, committed, with a
  "generated" comment at the top of each.
- **Names:** a key becomes `<namespace>_<path>` in snake case
  (`shopping-list` › `openItemCount` → `shopping_list_open_item_count`), so
  the generated accessors name the same text the web names.
- **Plurals:** `_one`, `_few`, `_many` and `_other` keys become one
  `<plurals>` entry with those quantities.
- **Interpolation:** `{{name}}` becomes a numbered argument (`%1$s`), in the
  order the English text names them, so every language passes arguments the
  same way; `{{count}}` in a plural is `%1$d`.
- **Plain text for a plural:** where English has a plural and Polish one
  plain text (as i18next allows), the Polish text becomes the plural's
  `other` form, which Compose uses for every count. The rule is one-way:
  plain English with a Polish plural fails the converter, because English
  is the default resource and its argument order sets every language's.
  The converter's test covers both cases.
- **Numbers and dates:** `number` and `datetime` are the formatters the
  files use (`{{points, number}}`, `{{date, datetime(…)}}` and the like).
  Each such value becomes a string argument that the app fills through one
  shared formatter for the member's language; the options in brackets are
  the web's and don't reach the resource.
- **Context keys:** an i18next context key (`body_timed`, `body_general`)
  becomes a resource of its own (`…_body_timed`), and the code picks it by
  its context. Two keys that give the same name fail the converter.
- **Escaping:** only what Compose resources read back: XML's `&amp;`,
  `&lt;` and `&gt;`, `\\` and `\n`. Android's `res/` escapes (`\'`, `\"`,
  `%%`, a leading `\@` or `\?`) would show as written, so quotes, `%`, `@`
  and `?` stay plain. A `jvmTest` reads converted texts back through
  `Res` to keep this true.
- **Refused:** the converter fails on what Compose can't express (`$t()`
  nesting, other formatters), naming the key, so a text that can't reach
  the phone is caught when it's written.
- **Drift check:** a Vitest test in `packages/translations` runs the
  converter and fails when the committed files differ, so `pnpm test` covers
  it with no JDK. Language follows the device, with the app's own choice
  from Settings (Android's per-app language) when set.

## Reasons

- One source and one check: the web and the phone can't show different
  words for the same thing.
- Compose resources are the platform's own mechanism, with plurals and
  system language on Android and iOS alike, and typed accessors that fail to
  compile on a key that's gone.
- Converting in Node keeps the check in `pnpm test`, as the token check is
  ([0003](0003-one-token-source.md)).
- Committed files show a text change's effect on the phone in review.

## Alternatives rejected

- **Reading the JSON at run time with an i18next port:** no typed keys, and a
  second plural engine to trust.
- **Generated Kotlin objects instead of resources:** loses the platform's
  language selection and plural rules, which we'd then write ourselves.
- **A Gradle task as the converter:** the check would need a JDK.
- **Generating at build time, not committed:** text changes wouldn't show in
  review, and building the app would need Node.
- **Leaving the server-only notification texts out with an exclude list:**
  the context keys would need no rule, but the list would be a second set of
  texts to keep in step with the JSON, and the app needs the notification
  texts in-app later anyway.
