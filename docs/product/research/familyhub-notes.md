# familyhub.pl: notes

familyhub.pl's "Notes" ("Notatki", page title "My Notes"): a private notebook
for each member, with text notes, checklists, voice, photo and drawing notes in
folders. Notes are not shared with the family.
Facts only, as seen on 2026-12-12; how they were gathered is in the [overview](familyhub-overview.md#how-this-was-gathered).

## Screens

- **Notes** (`/notes`): "All Notes" or one folder chosen in a folder bar;
  notes as coloured cards, "Pinned" first, then "Other"; buttons to create a
  note, a list, a voice note, a photo note and a drawing ([code], [texts]).
- **Folders:** "New Folder" / "Edit Folder" with "Folder Name" and "Color";
  edit and delete ([code]).
- **Create / edit note** dialog: "Note title", content ("Write your note..."),
  "Folder", "Background color" with presets and "Custom color" ([code]).
- **Create / edit list** dialog: items with checkboxes, "Add item",
  "Add sub-item", indent in/out, "Separator", items reordered by dragging;
  shows "{n} completed" ([code]).
- **Voice note** dialog: "Record up to 30 seconds of audio", record, play to
  preview, "Record Again", "Save Voice Note" ([code]).
- **Drawing** canvas, full screen: "Pencil", "Eraser", "Line", "Rectangle",
  "Circle", "Text", "Color", "Size", "Effect"; also "Draw on note" over a photo;
  warns about unsaved drawing on close ([code], [texts]).
- **Delete** confirmation: "This action cannot be undone." ([code]).
- **Empty state:** "No notes" / "Create your first note to get started" ([code]).

## Main flows

1. **Text note:** create › title (required: "Please enter a title") ›
   content › folder › colour › save ([code]).
2. **Checklist:** "Create list" › title › items (sub-items by indent,
   separators) › save; tick items on the card or in the dialog ([code]).
3. **Voice note:** record (max 30 s) › preview › save; titled "Voice Note
   ({m:ss})" by its length. Its content can't be edited later, only its title and folder
   ([code]).
4. **Photo note:** pick an image › saved as a note titled by the file name;
   can be drawn on ([code]).
5. **Drawing:** draw on the canvas › save; can be edited later ([code]).
6. **Pin / archive / restore / delete** a note from its card ([code]).
7. **Organise:** create folders, move a note to a folder or "No folder"
   ([code]).
8. **Offline:** notes created offline are kept and sent later ([code]).

## Data fields

- **Note:** owner, title, content (text), type (text, checklist, audio,
  photo, drawing), checklist items, drawing or image file, background colour,
  folder, pinned, archived, created and updated time ([code]).
- **Checklist item:** text, ticked, indent level, kind (item or separator)
  ([code]).
- **Folder:** owner, name, colour ([code]).
- **Files:** voice recordings and photos are stored as files and opened by a
  link that expires after an hour ([code]).
- **Order:** pinned first, then last updated ([code]).

## Sharing and who sees what

- Notes are private: "Your private notebook - only you have access to your
  notes", "All notes are 100% private and only visible to you" ([code], [texts]).
- Notes belong to the member, not to a family: the screen loads them by owner
  only ([code]).
- A per-member "Notes" feature access switch exists in family permissions
  ([texts]).

## Notifications

- None: no notification text or setting for notes ([texts]).

## Mobile vs web

- One screen for both; the voice recorder needs microphone access in the
  browser ([code]).

## Limits

- In the current free mode notes are open to all. In the paid mode (off now)
  notes were an "Ultimate" feature ([texts]).

## Not seen

- Sharing a note with another member or with the family.
- Search in notes, and rich text formatting ("Text notes with formatting"
  and a text editor switch are named, but the note dialog has a plain text
  field) ([texts], [config], [code]).
- Voice transcription: the paid-mode FAQ says voice memos are "transcribed
  automatically" and the texts have "Transcribing...", but the screen code
  saves the recording only ([texts], [code]).

## Sources

[code]: https://familyhub.pl/assets/Notes-DcIeS7wu.js
[faq]: https://familyhub.pl/faq
[texts]: https://familyhub.pl/assets/index-CV00lGSe.js
[config]: https://familyhub.pl/assets/index-CV00lGSe.js

- [Notes screen code][code], `/notes`, fetched 2026-12-12.
- [FAQ][faq]: its "What types of notes can I create?" answer shows only in
  paid mode; the text is in [the app's texts][texts].
- [App code and texts][texts].
