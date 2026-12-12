# 0007: Notes scope

Which features notes have now, later and never: familyhub.pl's notebook, in
Markdown, with each note private or shared with the family.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl's notes are a private notebook only, with text, checklist, voice,
photo and drawing notes ([research note](../research/familyhub-notes.md)). The
spec already said members write and share notes ([spec](../spec.md#features)).
The candidates from other apps are in the
[comparison](../research/other-apps-comparison.md#notes). How each feature
works is for the [notes](../../notes/README.md) domain.

## Decision

**Now**

- Text notes in Markdown (Nextcloud Notes).
- Checklists with sub-items.
- Folders with a colour; pin, archive and a colour per note.
- Each note is private to its member or shared with the family (adapted:
  familyhub.pl notes can't be shared; shared memos as in TimeTree).

**Later**

- Photo notes.
- Voice notes.
- Drawings.

**Out**

- Voice transcription.

## Reasons

- Sharing notes with the family is what the spec asked for and the main change
  from familyhub.pl.
- Markdown is plain and portable.
- Voice, photo and drawing notes need a recorder and a canvas for little
  family use at first.
- Transcription would need a speech service, which a small home server can't
  run well and an outside one would get the family's voice.

## Alternatives rejected

- **Leaner** (plain text and checklists; folders, pins and colours later):
  notes pile up quickly without folders and pins.
- **Fuller** (photo, voice and drawing notes now): familyhub.pl's own set,
  with more work up front for less-used note types.
