# 0009: HEIC is decoded by the bundled ffmpeg, and its original is stored as a JPEG

The sharp shipped for x64 and arm64 can't decode HEIC. The bundled minimal
ffmpeg ([0008](0008-video-stripped-and-posters-with-ffmpeg.md)) decodes it,
sharp makes the copies, and the stored original is a full-resolution JPEG
without metadata.

- **Status:** agreed, 2026-12-14, in [Chat Prototype: HEIC and video in the container image](/tasks/7b5f3a04-0714-4d77-84af-bc2ad3779e5a),
  answered by the CTO. Measured natively on x64; **none of the figures comes
  from a Raspberry Pi.**

## Context

[0004](0004-image-copies-without-metadata.md) gives HEIC from iPhones JPEG or
WebP copies, all without metadata, made by sharp one image at a time, and
keeps no file as sent. HEIC images are HEVC, which libvips' prebuilt binaries
leave out. [heic-and-video-run.md](../research/heic-and-video-run.md) has the
samples, commands and every figure.

## Decision

- **Does the shipped sharp decode HEIC?** No, on either architecture:
  - **x64, run natively:** sharp 0.35.6 (libvips 8.18.8, libheif 1.23.7)
    decodes AVIF but fails on every HEIC with `heif: Error while loading
    plugin: Support for this compression format has not been built in: HEVC
    (a suitable decoder plugin is libde265) (11.6003)`.
  - **arm64, from the build, not run:** `@img/sharp-libvips-linux-arm64` 1.3.5
    lists the same components as x64 (identical `versions.json`), and neither
    library holds an HEVC decoder (libde265 or x265). The same build without
    the decoder gives the same answer.
- **So ffmpeg decodes it:** the bundled build reads the HEIF (the primary
  item, its tile grid, `irot` and `imir`) and hands a PNG with the colour
  profile to sharp.
- **The stored original** is a full-resolution JPEG made by sharp from that
  decode: quality about 90, ICC profile kept, orientation baked into the
  pixels, no metadata. The HEIC as sent isn't kept, as 0004 says of every
  original. "Download original" offers it under the original name with `.jpg`
  in place of `.heic`.
- **Copies:** sharp makes the thumbnail (about 400 px) and display copy
  (about 1600 px) from the same decode, as for any image.
- **When ffmpeg can't decode it,** the HEIC is shared as a plain file
  ([0002](0002-any-file-type.md)), with its metadata. This is a known gap,
  and the spec says so.

### Handed to "Chat: images and video"

```sh
ffmpeg -nostdin -v error -threads 1 -i in.heic -frames:v 1 -filter_threads 1 -threads 1 \
  -c:v png -compression_level 1 -f image2 pipe:1     # into sharp: original JPEG, 1600 and 400 px
```

- **`-compression_level 1`:** 0.45 s instead of 2.1 s on x64 for a 12 MP
  grid, at the same peak.
- **One job at a time**, behind sharp's limit, with a 60 s timeout, as in
  [0008](0008-video-stripped-and-posters-with-ffmpeg.md). The unit's
  `SystemCallFilter` and `checkArchitecture` checks are the same as 0008's.
- **The PNG carries the HEIC's Exif** (GPS included) in an `eXIf` chunk. sharp
  must not be asked to keep metadata (`withMetadata`/`keepExif`), only the
  ICC profile.
- **Measure** the full-resolution JPEG original's memory, and test real
  iPhone files (Display P3, Apple's `irot`, 10-bit).

### Figures

Peak RSS, the largest of three runs. **Native x64, not capped, not a Pi.**
arm64 was not run.

| Job | Peak RSS, x64 | With 0019's x64 stress peak (249.5 MiB RSS / 264.4 MiB service) |
| --- | --- | --- |
| ffmpeg decodes a 12 MP, 48-tile HEIC (`-threads 1`, level 1) | 133.0 MiB, child | – |
| sharp, that PNG → 1600 px, in the server's process | +30.8 MiB | – |
| Both at once (ffmpeg pipes into sharp) | ≈ 164 MiB | ≈ 413 / 428 MiB |
| For comparison: sharp, 48 MP JPEG → 1600 px | +56.4 MiB | ≈ 306 / 321 MiB |

The size added is ffmpeg's own, counted once in
[0008](0008-video-stripped-and-posters-with-ffmpeg.md): 19.4 MB x64 /
14.1 MB arm64 unpacked, 7.0 / 6.5 MB compressed, from the research build;
the release's own build is 14.4 / 11.1 MB unpacked and 5.3 / 4.9 MB in the
tarball ([installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md#measured-from-the-release)). The HEIC
route adds nothing more. Against 0019's 50 MB rule, it adds well over 50 MB
while a HEIC is processed, so the chat build measures again with
`tools/load`, as 0019 asks of part 8.

ffmpeg's decode matched libheif (pillow-heif) within a mean of 0.5–2 of 255
per channel on the 12 MP grid, two other HEICs and ten Nokia conformance
files, including `irot` + `imir` and a grid.

## Reasons

- It keeps 0004's rules (no metadata in anything stored, no file as sent)
  using a binary the release already carries for video
  ([0008](0008-video-stripped-and-posters-with-ffmpeg.md)), so HEIC costs no
  more disk.
- A JPEG original opens on every browser and phone; a HEIC opens on few
  outside Apple's.
- Neither the shipped sharp nor this ffmpeg can write a HEIC, so a clean
  original has to be a new file in another format.

## Alternatives rejected

- **sharp with a system libvips and libheif:** Debian trixie's libvips is
  8.16.1, under sharp 0.35.6's required 8.18.8. It would also need sharp
  built from source with a compiler and `libheif-plugin-libde265` (+126 MiB
  amd64 / +130 MiB arm64 with libvips, from the package index), and the
  tarball can't count on any of it on Fedora or RHEL.
- **HEIC shown as a file only:** iPhones send HEIC by default, so most family
  photos would show no picture and would keep their location.
- **A WebP original:** smaller, but fewer apps open it than a JPEG.
- **Keep the HEIC as sent as the original:** its location reaches whoever
  downloads it.
- **Our own HEIF editor that blanks the Exif item in place:** keeps the HEVC
  data, but a hand-written ISOBMFF writer for untrusted files is fragile.

## Measured in the release

Figures come from `tools/load`'s media step run under the release's systemd
unit, in a Podman container capped at 2 GB: x64 native and arm64 under qemu.
**Not a Raspberry Pi**, and under qemu the unit's hardening may not be
enforced ([architecture 0019](../../architecture/decisions/0019-memory-baseline.md)).
The video and HEIC samples are small fixtures until pinned downloads are
added, so the figures below mean nothing before then.

| Job | Peak RSS, x64 | Peak RSS, arm64 (qemu) | With 0019's stress peak |
| --- | --- | --- | --- |
| ffmpeg decodes a 12 MP HEIC, then sharp's copies | not yet measured | not yet measured | not yet measured |
| Time of the job | not yet measured | not yet measured | – |
| Size of the stored JPEG original | not yet measured | not yet measured | – |

## Caveats

- **Not a Pi.** The memory figures are native x64; arm64 sharp was shown from
  its build, not run.
- **10-bit HDR and gain maps from newer iPhones are lost:** the original is an
  8-bit JPEG of the main image. Accepted for a family chat.
- **Real iPhone files weren't tested.** The grid is a real camera file, but
  its GPS and make were added by ExifTool, which can't write `irot`.
  Rotation was tested on Nokia's conformance files.
- **An Exif Orientation inside a HEIF is ignored,** as the HEIF rules expect;
  only `irot` and `imir` turn the picture.
- **C005**, a conformance file whose primary item is its 128×72 thumbnail,
  decodes to that thumbnail, as its `pitm` says.
