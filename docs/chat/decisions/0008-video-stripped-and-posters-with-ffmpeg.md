# 0008: Video is stripped by stream copy and gets a poster frame, with a minimal ffmpeg

On upload the server strips a video's metadata, location included, without
re-encoding, and makes a poster-frame thumbnail. Both are done with a minimal
LGPL ffmpeg and ffprobe that every release carries, so the container image
has them too.

- **Status:** agreed, 2026-12-14, in [Chat Prototype: HEIC and video in the container image](/tasks/7b5f3a04-0714-4d77-84af-bc2ad3779e5a),
  answered by the CTO. Measured natively on x64; **none of the figures comes
  from a Raspberry Pi.**

## Context

[0004](0004-image-copies-without-metadata.md) left video unprocessed, with its
location, as a known gap. Stripping a container's metadata without
re-encoding needs ffmpeg, which neither install had. The release tarball
carries its own Node ([installation 0003](../../installation/decisions/0003-bundled-node.md)),
and the image is built from those tarballs
([installation 0002](../../installation/decisions/0002-install-methods.md)),
on a 2 GB server ([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md))
whose memory baseline is [architecture 0019](../../architecture/decisions/0019-memory-baseline.md).
Every file type may still be shared ([0002](0002-any-file-type.md)).
[heic-and-video-run.md](../research/heic-and-video-run.md) has the samples,
commands and every figure.

## Decision

- **ffmpeg goes in:** a minimal LGPL 2.1+ `ffmpeg` and `ffprobe`, built by
  the release pipeline per architecture from ffmpeg source pinned by sha256.
  It ships in the tarball beside Node, and the image gets it from the
  tarball. How it ships is
  [installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md).
  The measured build is ffmpeg 9.1.
- **Stripping** is a stream copy, so it needs no decoder and is meant to work
  for codecs this build can't decode (AV1, ProRes and the like; not yet
  tried), as long as the container is one it reads (MOV, MP4, Matroska,
  WebM). The stripped file is the stored video;
  the file as sent isn't kept, as for images.
- **Poster frame:** one frame at 1 s, or at half the duration for shorter
  clips, turned by the display matrix, at most 1600 px on its long side. sharp
  makes the 400 px thumbnail from it, and the poster is the display copy. A
  failed poster means "no thumbnail" and never rejects the upload.
- **A video the build can't read** (another container, or ffmpeg fails) is
  shared as a plain file with its metadata, as before
  ([0002](0002-any-file-type.md)), and the spec says so.

### Handed to "Chat: images and video"

```sh
ffprobe -nostdin -v error -show_format -show_streams -of json in.mov   # duration, streams, rotation
ffmpeg -nostdin -v error -y -i in.mov -map 0:v -map 0:a? -c copy \
  -map_metadata -1 -map_metadata:s:v -1 -map_metadata:s:a -1 -map_chapters -1 \
  -movflags +faststart -fflags +bitexact out.mov                       # same container as the input
ffmpeg -nostdin -v error -threads 1 -ss 1 -i in.mov -frames:v 1 \
  -vf scale=1600:1600:force_original_aspect_ratio=decrease:force_divisible_by=2 \
  -filter_threads 1 -threads 1 -c:v png -compression_level 1 -f image2 pipe:1   # into sharp
```

- **`-threads 1`:** 164 MiB at 4K against 184 MiB with 2, for about 0.2 s
  more on x64.
- **One job at a time:** ffmpeg runs as a short-lived child process, started
  with an argument list and no shell, behind the same one-at-a-time limit as
  sharp (`ConcurrencyLimit(1)`), never beside an image job.
- **Timeouts:** each ffmpeg or ffprobe run is killed after 60 s, to be set
  again from the real-Pi figures. On x64 the slowest job took 0.53 s.
- **The unit:** check that ffmpeg runs as a child under the unit's
  `SystemCallFilter=@system-service` and the rest of its hardening, on both
  architectures.
- **The release check:** `checkArchitecture` also checks the bundled ffmpeg
  binaries ([installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md)).
- **Measure again** with `tools/load` and media, as 0019's 50 MB rule asks,
  and test real phone clips (iPhone MOV with `mebx` tracks, Android MP4, AV1).

### Figures

Peak RSS of each child process, the largest of three runs. **Native x64, not
capped, not a Pi.** arm64 was not run.

| Job | Peak RSS, x64 | With 0019's x64 stress peak (249.5 MiB RSS / 264.4 MiB service) |
| --- | --- | --- |
| Strip, 4K HEVC MOV | 10.9 MiB | 260 / 275 MiB |
| Strip, 1080p H.264 MP4 | 12.1 MiB | 262 / 277 MiB |
| Poster, 4K HEVC, `-threads 1`, then sharp's 400 px (+7.7 MiB) | 164.3 MiB | 422 / 436 MiB |
| Poster, 1080p H.264, `-threads 1` | 46.9 MiB | 296 / 311 MiB |
| ffprobe | ≤ 11.8 MiB | – |

| Size added | x64 | arm64 | How |
| --- | --- | --- | --- |
| `ffmpeg` + `ffprobe`, unpacked (tarball installed, image layer) | 19.4 MB | 14.1 MB | from the build (arm64 cross-built, not run) |
| The same, gzip -9 (tarball download) | 7.0 MB | 6.5 MB | from the build |

- **The release's own build is smaller:** 14.4 / 11.1 MB unpacked and
  5.3 / 4.9 MB gzipped in the tarball
  ([installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md#measured-from-the-release)).
- **Idle and steady figures don't change:** ffmpeg isn't resident; it costs
  disk only until a video is uploaded.
- **Against 0019's rule:** a 4K poster adds about 172 MiB to the stress peak
  while it runs, so the chat build measures again with `tools/load`, as 0019
  already asks of part 8. It still leaves about 1.5 GiB of the 2 GB.

## Reasons

- Stream copy strips every location, make, model and time tag tested (by
  ExifTool and ffprobe), with the video and audio md5s unchanged and the
  rotation kept. A family's videos stop carrying their home's location.
- A build with only the demuxers and decoders chat needs has far less attack
  surface for untrusted uploads than a full build, is about 15–17 times
  smaller, and uses 22–39 MiB less per job.
- Building from pinned source keeps "the tarball and the image carry the same
  bits" and works on every supported system, which a distribution's ffmpeg
  doesn't.
- The 4K poster's 164 MiB peak is well under the 300 MiB the Prototype set.

## Alternatives rejected

- **BtbN's prebuilt LGPL static build, pinned by sha256:** no build step, but
  292 / 243 MB unpacked and 123 / 113 MB compressed per architecture, with
  every demuxer and decoder exposed to uploads. It is the way back if the
  source build proves fragile in part 12.
- **Debian's ffmpeg in the image:** +444 MiB (amd64) / +409 MiB (arm64), from
  the package index, with LLVM through mesa; image only, so the tarball
  differs from the image.
- **The distribution's ffmpeg for the tarball:** Fedora's `ffmpeg-free` and
  RHEL without RPM Fusion lack the HEVC decoder.
- **Re-encoding videos:** slow on a Pi, loses quality, and isn't needed to
  strip metadata.
- **Video stays unprocessed:** every tested route to strip it fits the Pi.

## Measured in the release

Figures come from `tools/load`'s media step run under the release's systemd
unit, in a Podman container capped at 2 GB: x64 native and arm64 under qemu.
**Not a Raspberry Pi**, and under qemu the unit's hardening may not be
enforced ([architecture 0019](../../architecture/decisions/0019-memory-baseline.md)).
The video and HEIC samples are small fixtures until pinned downloads are
added, so the figures below mean nothing before then.

| Job | Peak RSS, x64 | Peak RSS, arm64 (qemu) | With 0019's stress peak |
| --- | --- | --- | --- |
| Strip, 4K HEVC MOV | not yet measured | not yet measured | not yet measured |
| Strip, 1080p H.264 MP4 | not yet measured | not yet measured | not yet measured |
| Poster, 4K HEVC | not yet measured | not yet measured | not yet measured |
| Poster, 1080p H.264 | not yet measured | not yet measured | not yet measured |
| Time of each job | not yet measured | not yet measured | – |

## Caveats

- **Not a Pi.** Every memory figure is native x64; arm64 is expected to be
  close (the frame buffers are the same size) but wasn't measured. The
  real-Pi run 0019 calls for measures them.
- **Synthetic clips.** The samples are test patterns with tags written by
  ffmpeg. Real phone files carry `mebx` tracks, Dolby Vision, HDR and more,
  which the chat build tests. AV1 and ProRes weren't tried for stream copy.
- **What stream copy keeps:** generic handler names, `vendor_id` and the
  encoder's own notes inside the coded stream (such as x264's settings). No
  camera location or identity was found there in the tests.
