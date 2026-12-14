# 0023: Each release also ships a minimal ffmpeg, built from pinned source

Every release tarball carries a minimal LGPL `ffmpeg` and `ffprobe` beside
its Node, built by the release pipeline per architecture from ffmpeg source
pinned by sha256. The image gets them from the tarball.

- **Status:** agreed, 2026-12-14, in [Chat Prototype: HEIC and video in the container image](/tasks/7b5f3a04-0714-4d77-84af-bc2ad3779e5a),
  answered by the CTO.

## Context

Chat strips video metadata, makes poster frames and decodes HEIC with ffmpeg
([chat 0008](../../chat/decisions/0008-video-stripped-and-posters-with-ffmpeg.md),
[chat 0009](../../chat/decisions/0009-heic-decoded-by-ffmpeg.md)). The tarball
carries its own runtime ([0003](0003-bundled-node.md)), and the image is built
from the tarballs with no compile step ([0002](0002-install-methods.md),
[0018](0018-container-image-on-ghcr.md)). The supported systems go down to
RHEL 9, with glibc 2.34 ([0001](0001-supported-systems.md)).

## Decision

This extends [0003](0003-bundled-node.md):

- **What ships:** `ffmpeg/bin/ffmpeg` and `ffmpeg/bin/ffprobe` beside `node/`
  in each tarball, with the LGPL 2.1 licence text and the exact configure
  line. The ffmpeg source tarball is attached to the GitHub Release and
  listed in the signed `SHA256SUMS` ([0013](0013-release-signing.md)).
- **The pin:** the ffmpeg version and its source tarball's sha256 go in
  `scripts/release/pins.json`, as Node's do. The measured build is 9.1.
- **The build:** `--disable-autodetect --disable-everything` with an explicit
  list of protocols, demuxers, muxers, decoders, parsers, the png encoder
  and filters (the list is in [the research note](../../chat/research/heic-and-video-run.md#the-minimal-ffmpeg-build)),
  zlib static, no `--enable-gpl` and no `--enable-nonfree`. It is built
  against a glibc no newer than 2.34.
- **The release check:** `checkArchitecture` checks each binary's
  architecture, that its `DT_NEEDED` lists only glibc's libraries, and that
  no `GLIBC_` symbol version is above 2.34.
- **ffmpeg security releases** mean a new NotHomeAlone release, as Node's do
  ([0003](0003-bundled-node.md), [0020](0020-release-check.md)).
- **Size:** 19.4 MB x64 / 14.1 MB arm64 unpacked, 7.0 / 6.5 MB compressed,
  measured from a build of 9.1 (arm64 cross-built), not the release's own.

## Reasons

- ffmpeg reads untrusted uploads; a build with only what chat needs has far
  less attack surface than a full one, and is about 15–17 times smaller.
- The tarball and the image keep carrying the same bits, on every supported
  system.
- The pin, the release check and the signature cover it as they cover Node.

## Alternatives rejected

- **BtbN's prebuilt LGPL static build, pinned by sha256:** about 116 MB (x64)
  / 106 MB (arm64) more per gzipped tarball, and every demuxer and decoder
  exposed. It is the way back if
  the source build proves fragile.
- **The system's ffmpeg:** Fedora and RHEL lack the HEVC decoder, and the
  image would differ from the tarball.
