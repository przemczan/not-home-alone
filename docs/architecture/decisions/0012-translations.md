# 0012: i18next with JSON files per language in a shared package

UI text lives in JSON files per language in a shared translations package,
loaded with i18next by the web app and usable by a future mobile app.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

The UI ships in Polish and English, all text in translation files from the
first screen, with an instance default and a language per member
([product 0003](../../product/decisions/0003-ui-languages.md)).

## Decision

- **Library:** i18next, with `react-i18next` in the web app.
- **Format:** one JSON file per language and namespace, in
  `packages/translations`; plurals as i18next plural keys (`_one`, `_few`,
  `_many`, `_other`).
- A new language is a new set of files, not a code change.

## Reasons

- Plain JSON files can be loaded by any client: a TypeScript mobile app uses
  them as they are, a native one can convert them at build time.
- i18next is widely used and has React bindings.

## Alternatives rejected

- **FormatJS / react-intl with ICU messages:** fine, but ICU strings are
  harder for a translator to edit and tie the files to an ICU parser.
- **Leaving it for a later Grilling:** text must be in translation files
  from the first screen.
