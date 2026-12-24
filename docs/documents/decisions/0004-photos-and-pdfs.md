# 0004: A document takes 1 to 10 photos or PDFs, checked by their content

Photos and PDFs only, up to 10 per document, each within the instance's size
limit. What a file is comes from its bytes, not its name.

- **Status:** photos and PDFs, one or more, agreed with the user, 2026-12-22, in the Initiative [Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3). The rest settled, 2026-12-24, in [Documents: spec, decisions and build plan](/tasks/346abb24-3ffa-4d9b-bfd2-5b4dd11322b2), and not yet confirmed by the user.

## Context

Chat takes any file and up to 10 per message
([chat 0002](../../chat/decisions/0002-any-file-type.md),
[0013](../../chat/decisions/0013-files-as-built.md)). The platform already has
uploads, a size limit and prepared photos
([architecture 0008](../../architecture/decisions/0008-file-storage.md),
[chat 0014](../../chat/decisions/0014-images-and-video-as-built.md)).

## Decision

- **Photos:** every image format the platform prepares, HEIC included. They
  are stored prepared, so without the place they were taken.
- **PDFs:** stored as sent.
- **Refused:** everything else, a photo the server can't read included.
- **1 to 10 files** per document. Each earlier version has its own.
- **Size:** the instance's limit per file; Documents adds none of its own.

## Reasons

- A paper is scanned, photographed or sent as a PDF; both types open on every
  phone and in every browser.
- 10 covers a policy photographed page by page, and is the number chat uses.
  A longer paper is better as one PDF.
- Knowing the type for sure lets the file open in place, not only download.

## Alternatives rejected

- **Any file type, as chat:** office files couldn't be shown in the app.
- **Trusting the name or declared type:** a web page named `.pdf` would be
  taken for one.
- **Keeping photos exactly as sent:** the platform's one way of storing photos
  removes their location, which nobody means to share with a receipt.
