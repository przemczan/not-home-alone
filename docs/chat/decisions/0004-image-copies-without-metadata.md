# 0004: Images get a thumbnail and a display copy, all without metadata

On upload the server strips an image's metadata, location included, and makes
a thumbnail and a display copy. The original stays, without metadata. Video
isn't processed yet.

- **Status:** agreed, 2026-12-12, in [Grilling: chat details](/tasks/6c086c4d-7923-46ac-bada-5e570e92bbc6).

## Context

Photos from a phone carry their location, camera and times. Chat shows images
in the page only as the server's own copies
([0002](0002-any-file-type.md)). The server has 2 GB of memory
([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md)),
and stored files are write-once
([installation 0006](../../installation/decisions/0006-update-rollback-with-files.md)).
The web app, the future mobile app and the API all upload the same way
([architecture 0008](../../architecture/decisions/0008-file-storage.md)).

## Decision

- **On upload,** the server turns the image the right way up, strips all
  metadata (location, camera, times) and keeps the colour profile. The stored
  original is this stripped copy; the file as sent isn't kept.
- **Copies:** a thumbnail (about 400 px) and a display copy (about 1600 px).
  HEIC from iPhones gets JPEG or WebP copies.
- **In chat:** thumbnails in the message; a tap opens the display copy;
  "Download original" gives the full-size original without metadata.
- **On the server:** sharp (libvips), one image at a time, with its cache off.
- **Video** gets no thumbnail and keeps its metadata, location included, for
  now. A known gap, left to the build.

> Use sharp (libvips) with concurrency 1 and its cache off, so the 2 GB Pi
> stays flat. HEIC from iPhones gets JPEG or WebP thumbnail and display
> copies. Keep the colour profile when stripping. Videos keep their metadata,
> location included, for now: write that down in the spec as a known gap, and
> add it as an open question in chat's README for the build (stripping
> container metadata without re-encoding needs ffmpeg in the image). (the
> answerer)

## Reasons

- A photo of a child at home must not carry the home's location to whoever it
  is later forwarded to.
- Small copies keep chat fast on phones; the original stays for printing.
- One image at a time with libvips fits the 2 GB Pi.
- Stripping on the server covers every client alike.

## Alternatives rejected

- **Thumbnails only, originals as sent:** location reaches everyone who
  downloads the photo.
- **Resize every image to about 2048 px and keep no original:** saves disk but
  loses the full-size photo.
- **Stripping in the client:** each client must get it right, and the API
  would take photos with location.
