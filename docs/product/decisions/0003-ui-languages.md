# 0003: Polish and English, translations built in, chosen per member

The UI ships in Polish and English, with all its text in translation files from
the start; the instance has a default language and each member may pick their own.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl ships in seven languages, Polish by default, and each person picks
theirs in Settings ([overview](../research/familyhub-overview.md#languages)).
The family running NotHomeAlone is Polish; other self-hosters mostly read English.

## Decision

- The UI ships in **Polish and English** at first.
- All UI text lives in translation files from the first screen, so a new
  language is a new file, not a code change.
- The instance has a **default language**, set at install. A new member starts
  in it, and each member may pick their own language.

## Reasons

- Polish serves the family, and English opens it to other self-hosters.
- Building translations in from the start costs little; adding them later
  means touching every screen.
- A grandparent or a guest may want another language than the family's.

## Alternatives rejected

- **English only at first, translations later:** the family's own language
  would wait, and adding translations later means touching every screen.
- **Polish only:** closes it to everyone else.
- **familyhub.pl's seven languages:** five more to translate and keep up for
  no known reader.
- **One language for the whole instance:** fails a member who needs another.
- **Following the browser's language:** a shared family tablet would decide
  for everyone; it may still pick the default at install.
