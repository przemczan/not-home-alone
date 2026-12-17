# 0014: Images, HEIC and video as built

How image copies, HEIC and video were built: the media seam on the platform,
the one slot and its limits, what is made of each kind of file, the table, the
two-step `FilePreparer`, the copy routes, the web, and the ffmpeg build.

- **Status:** agreed, 2026-12-14, in [Chat: images and video](/tasks/bc3e159a-eed0-4dc7-bd30-1bf7a6e93ac9).

## Context

[0004](0004-image-copies-without-metadata.md) decided image copies without
metadata, [0008](0008-video-stripped-and-posters-with-ffmpeg.md) video by
stream copy with a poster frame, and [0009](0009-heic-decoded-by-ffmpeg.md)
HEIC decoded by ffmpeg. [0013](0013-files-as-built.md) left a seam,
`FilePreparer`, for them. The [spec](../spec.md) gives the rules;
[installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md) gives
the ffmpeg every release ships, and [modules 0013](../../modules/decisions/0013-module-contract-as-built.md)
the contract.

## Decision

**The media seam** (`apps/server/src/platform/media/`). Modules get
`ModulePlatform.media`, a `ModuleMedia` (`module-media.ts`) with one call,
`prepare(source, store)`. It holds the server's one media slot for the whole
job, hands each file it made to `store` once, and answers what became of the
file:

| Answer | Means |
|---|---|
| `plain` | Kept as sent, with its metadata. |
| `image` | The original stored upright without metadata, with copies. |
| `video` | The original stripped, with copies of its poster, or none. |

It never throws for a file's content: what it can't prepare is `plain`. It
throws `MediaProcessingBusy`, and whatever `store` throws.

- `SharpImages` does the images, `Ffmpeg` runs the tools, and `MediaPreparer`
  picks the path and makes the copies.
- `Ffmpeg` runs `ffmpeg` and `ffprobe` as child processes with `spawn`, an
  argument list and no shell. A run is killed after 60 seconds, and its output
  is capped.
- Work files go in `<dataDir>/media-work/`, one folder a job, deleted after.
  `main.ts` empties the folder at start, after the storage start sweep, under
  the instance lock.

**One slot.** A `ConcurrencyLimit(1)`, moved from accounts to
`platform/concurrency-limit.ts`, is shared by avatars, chat images, HEIC and
video. A job that waits more than 30 seconds for it throws
`MediaProcessingBusy`, answered 503 `busy` with `Retry-After`, by chat and by
the avatar route alike. A job holds the slot from its first read to its last
copy, so two files' memory never adds up on the 2 GB server.

**Images.** JPEG, PNG, WebP, AVIF, GIF and TIFF, found from the bytes, never
from the declared type.

- **Original:** upright, no metadata but the ICC profile, in its own format:
  JPEG at quality 90, PNG lossless, WebP at 90, AVIF at 70, GIF as it is (an
  animated one stays animated), TIFF lossless.
- **Copies:** a thumbnail of at most 400 px and a display copy of at most 1600
  px on the long side, both WebP at quality 80, never enlarged.
- **Limit:** 100 megapixels. SVG, PDF and every other type stay downloads.
- An image sharp can't decode, or that is over the pixel limit, is shared as a
  plain file with its metadata (a known gap in the spec).

**HEIC** (a `heif` file with an `hevc` stream): ffmpeg decodes it to PNG, and
the original is stored as a JPEG at quality 90 named `.jpg` in place of
`.heic` or `.heif`, with the ICC profile kept, the rotation applied and no
metadata. The copies are the same. AVIF stays with sharp.

**Video** (MOV, MP4, Matroska or WebM, as `ffprobe` finds):

- Stripped by stream copy into the same container: WebM when every stream is
  VP8, VP9, Opus or Vorbis, else Matroska; MOV or MP4 by the major brand. It
  has `-movflags +faststart` and keeps its rotation.
- The poster frame is taken at 1 s, or at half the duration of a clip under
  2 s, at most 1600 px, and gives the copies. A failed poster gives no copies
  and never a refused post.
- A video the build can't read is shared as a plain file.

**ffmpeg missing.** `FFMPEG_DIR` (`apps/server/src/platform/config.ts`) is an
optional absolute folder holding `ffmpeg` and `ffprobe`. Its default is
`<release>/ffmpeg/bin`, found from Node's own path (`process.execPath`). At
start the server checks once that both exist and can be run. If not, it logs
one warning naming the folder, video and HEIC are shared as plain files, and
the server still starts.

**Data model**, migration `0045_chat_image_copies`, on `chat_message_files`:
`thumbnail_file_id` and `display_file_id` (nullable, foreign keys to `files`),
and `width` and `height` (nullable).

- Indexes on `(family_id, thumbnail_file_id)` and
  `(family_id, display_file_id)` let `owns` answer without a scan.
- `fileKindOf` answers `image` only when the file has copies. `ChatMessage`
  files gained `thumbnailUrl`, `displayUrl`, `width` and `height`.
- Copies are deleted with their message, conversation or the module's data.
  Their bytes count in the author's storage use; the file count stays the
  files members sent, so a photo is one file in Settings › Files. `owns` is
  true for them, so the generic files route answers 404.

**The two-step `FilePreparer`** (`application/prepare-files.ts`) is async:

1. **Prepare**, outside the transaction, after a `ModuleUploads.check` that
   claims nothing: each file goes through `ModuleMedia.prepare`, and its
   copies are stored through the storage port.
2. **Attach**, inside the post's transaction: claim the uploads, insert the
   rows, and delete the as-sent file.

A failed or lost post removes what it made. `PostMessage` checks that the
member may post before it prepares, so a refused post never holds the slot.

**Routes.**

| Route | Does |
|---|---|
| `GET`, `HEAD /api/v1/chat/files/:fileId/thumbnail` | The thumbnail, inline. |
| `GET`, `HEAD /api/v1/chat/files/:fileId/display` | The display copy, inline. |

They take the same access rule as the original: the conversation's members
only, else 404, and 404 for a file with no copy. The original stays an
attachment. A copy is WebP the server made, so it may be inline; the other
headers are the files route's.

**Web.** `MessageAttachment` shows an image's thumbnail inline, as a button
"Open <name>", its box sized to the image's shape (at most 320px tall, no wider
than the bubble), and a video's display copy as its poster. The design-system
`ImageViewer`, on `Dialog`, shows the display copy with the name, "Download
original" and Close. The strings are in `chat.json` › `files`, in English and
Polish.

**The ffmpeg build.** `scripts/release/ffmpeg/build-ffmpeg.sh` builds the
minimal LGPL ffmpeg 9.1, with static zlib 1.4 first, with the configure line of
[the research note](../research/heic-and-video-run.md). It checks each source
by sha256 from `scripts/release/pins.json` › `ffmpeg` and `zlib`. The run
environment (`.devcontainer/Dockerfile`, build stage `ffmpeg`) builds it from a
byte-for-byte copy in `.devcontainer/ffmpeg/`, with `pins.env`, checked by
`scripts/release/ffmpeg/devcontainer-copy.test.ts`, and sets
`FFMPEG_DIR=/opt/ffmpeg/bin`. The tarball and the image ship it as
[installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md)
describes.

## Consequences

- A photo or video takes the one slot for a second or more. Members who send
  many at once may see 503 and send again.
- A copy is a file of its own: a message with an image holds three files, and
  a post that fails after preparing deletes them.
- A video is stored stripped, so the original a member downloads has no
  location. A HEIC downloads as a JPEG.
- Without ffmpeg, chat still works; video and HEIC are plain files with their
  metadata.
- **Not measured here:** real phone files (an iPhone MOV with `mebx` tracks, a
  Display P3 10-bit HEIC, an Android MP4, AV1) and the memory run on the Pi.
  The release didn't measure them either; they are still open in
  [installation 0023 › Caveats](../../installation/decisions/0023-bundled-ffmpeg.md#caveats),
  with `tools/load`'s media step.

**Departures from the Plan:**

- `ffprobe` 9.1 rejects `-nostdin` ("Option not found"), so `probe` runs
  without it; ffmpeg runs keep it.
- The poster filter doesn't enlarge small videos:
  `scale=w='min(1600,iw)':h='min(1600,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`
  in place of 0008's `scale=1600:1600:...`, which made a 320x180 clip 1600x900.
- `avatarProcessor` is now required by accounts, so it can't get a second slot
  by default. The CLI commands, which make no avatars, pass one with its own
  slot.
- `media-work/` is emptied in `main.ts` after the storage start sweep, under
  the instance lock.
- Indexes on `(family_id, thumbnail_file_id)` and
  `(family_id, display_file_id)`, so `owns` doesn't scan.
- `PostMessage` checks that the member may post before it prepares, so a
  refused post never holds the media slot.
- The HEIC fixture's `irot` box was written by editing the HEIF boxes, as no
  tool wrote it, and there is no HEIC grid fixture
  (`apps/server/test-fixtures/media/README.md`).

## Alternatives rejected

- **Making the copies in the post's transaction:** a transaction would be held
  open for seconds, and SQLite has one writer.
- **A slot of its own for avatars:** two jobs could then run together, and
  their memory would add up.
- **Trusting the declared type:** a member's file could name any type; the
  bytes decide.
- **Refusing a video or image that can't be prepared:** [0002](0002-any-file-type.md)
  lets any file be shared, so it is shared as a plain file.
