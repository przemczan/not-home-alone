# 0002: Any file type; only what the server processed is shown inline

A member may share a file of any type. Images show in the page only as copies
the server made, video and audio play in the page's player, and every other
file is a download.

- **Status:** agreed, 2026-12-12, in [Grilling: chat details](/tasks/6c086c4d-7923-46ac-bada-5e570e92bbc6).

## Context

Chat shares photos and other files
([product 0008](../../product/decisions/0008-chat-scope.md)); familyhub.pl
shares images only
([research](../../product/research/familyhub-chat.md#main-flows)). Files are
stored and served behind the storage port
([architecture 0008](../../architecture/decisions/0008-file-storage.md)). A
file shown in the page, such as SVG or HTML, can run script in the app's
origin.

## Decision

- **Any type** may be shared.
- **Shown inline:** an image's thumbnail and display copy, which the server
  made itself ([0004](0004-image-copies-without-metadata.md)).
- **Played in the page:** video and audio, in the page's own player.
- **Download only:** every other file, SVG, HTML and any type the server
  didn't process included.
- Every file the server didn't make, video and audio included, is served with
  `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`,
  never inline: the player still plays it, and opened on its own it
  downloads.

> Only images the server has decoded and re-encoded (its thumbnail and
> display copy) are shown inline. SVG, HTML and any type the server didn't
> process are download only, served with Content-Disposition: attachment and
> X-Content-Type-Options: nosniff, never inline. (the answerer)

## Reasons

- A family shares tickets, school PDFs, scans and recordings; an allow-list
  would refuse an ordinary file.
- Serving unprocessed files as downloads only removes the risk an allow-list
  guards against: nothing a member uploads runs in the app.

## Alternatives rejected

- **An allow-list** (images, video, audio, PDF, office documents): refuses
  ordinary files and still needs the download-only rule.
- **Images only, as familyhub.pl:** leaves out the documents a family passes
  around.
