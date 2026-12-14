# 0023: Each release also ships a minimal ffmpeg, built from pinned source

Every release tarball carries a minimal LGPL `ffmpeg` and `ffprobe` beside
its Node, built by the release pipeline per architecture from ffmpeg source
pinned by sha256. The image gets them from the tarball.

- **Status:** agreed, 2026-12-14, in [Chat Prototype: HEIC and video in the container image](/tasks/7b5f3a04-0714-4d77-84af-bc2ad3779e5a),
  answered by the CTO. Built into the release pipeline since, and its sizes
  measured; its image, its media figures and its tests on real hardware and
  files are still open (see [Caveats](#caveats)).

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
  in each tarball, with the licence texts and the exact configure line (see
  [The files that ship](#the-files-that-ship)).
- **The pin:** the ffmpeg version and its source tarball's sha256 go in
  `scripts/release/pins.json`, as Node's do, with zlib's and the build
  container's. The research build was 9.1.
- **The build:** `--disable-autodetect --disable-everything` with an explicit
  list of protocols, demuxers, muxers, decoders, parsers, the png encoder
  and filters (the list is in [the research note](../../chat/research/heic-and-video-run.md#the-minimal-ffmpeg-build)),
  zlib static, no `--enable-gpl` and no `--enable-nonfree`. It is built
  against a glibc no newer than 2.34 (see [The build container](#the-build-container)).
- **The release check:** `checkArchitecture` checks each binary's
  architecture and its libraries and glibc versions (see
  [The release check](#the-release-check)).
- **ffmpeg security releases** mean a new NotHomeAlone release, as Node's do
  ([0003](0003-bundled-node.md), [0020](0020-release-check.md)).

### The build container

One script, `scripts/release/ffmpeg/build-ffmpeg.sh`, builds zlib and then
ffmpeg for one architecture (`--arch x64|arm64`; `--sources <folder>` takes
the source tarballs from a folder instead of downloading them, and each is
checked against its pinned sha256 either way).
`scripts/release/ffmpeg/build.ts` runs it in a build container made from
`scripts/release/ffmpeg/Containerfile`:

- **Debian bullseye, pinned by index digest.** The image and its digest are
  `ffmpegBuildContainer` in `pins.json`. Bullseye's glibc is 2.31, older than
  the 2.34 a release promises, so nothing built there needs a newer one.
- **Only an old-glibc sysroot.** The binaries are built against bullseye's
  glibc and link zlib statically. Nothing of bullseye ships.
- **apt reads `snapshot.debian.org` at a fixed date,** so the compiler and
  the other tools are the same in every build. It reads bullseye's
  `debian-archive` copy (archive.debian.org): since bullseye's support ended,
  the `debian` and `debian-security` archives no longer hold its packages.
- **arm64 is cross-built** on x64 with `gcc-aarch64-linux-gnu` and
  `libc6-dev-arm64-cross`. x64 is built natively. The same container builds
  both.
- **Not the Arm GNU toolchain** of [the research note](../../chat/research/heic-and-video-run.md):
  it ships glibc 2.38, too new for RHEL 9.

### The cache

A build is kept in `.cache/release/ffmpeg/<arch>-<key>/`. The key is a hash
of the ffmpeg, zlib and build container pins, `build-ffmpeg.sh` and the
`Containerfile`, so ffmpeg is rebuilt only when one of them changes. The
release workflow's build job restores that folder with `actions/cache`, keyed
by `node scripts/release/ffmpeg/build.ts --cache-key`, builds both
architectures before `pnpm test` and saves the folder at once, so a failing
test never throws a fresh build away. The tests run with `FFMPEG_DIR` set to
the x64 build's `bin/`, so they check the ffmpeg the release ships, and the
tarball step finds both builds cached. A build that fails halfway is never
taken for a cached one.

### The files that ship

In each tarball's `ffmpeg/` folder, and nothing else of the build:

| File | What it is |
| --- | --- |
| `bin/ffmpeg`, `bin/ffprobe` | the stripped binaries, mode 0755 |
| `LICENSE` | ffmpeg's `COPYING.LGPLv2.1` |
| `LICENSE.zlib` | zlib's licence |
| `CONFIGURATION.txt` | the configure line as run, and the build configuration `ffmpeg -buildconf` prints |

The stage layout check requires all five. The image's `Dockerfile` unpacks
the tarball, so ffmpeg lands in `/opt/nothomealone/ffmpeg/bin`. The server
looks for `<release>/ffmpeg/bin`, found from its Node, so the image needs no
`FFMPEG_DIR`; setting `FFMPEG_DIR` to another folder overrides it.

### The Release source assets

For the LGPL source offer, each Release carries the `ffmpeg-<version>.tar.xz`
and `zlib-<version>.tar.gz` source tarballs it was built from, as assets.
Both are listed in the signed `SHA256SUMS`
([0013](0013-release-signing.md)), so they are the exact bytes the pins name.

### The release check

`checkArchitecture` reads each ELF binary in TypeScript, with no `readelf`
needed. For ffmpeg and ffprobe it fails the release when:

- the architecture isn't the tarball's;
- `DT_NEEDED` lists a library that isn't glibc's (`libc`, `libm`, the
  dynamic loader, `libpthread`, `libdl`, `librt`);
- any `GLIBC_` symbol version is above 2.34.

Node and the native modules keep their architecture check.

### Smoke tests

- `container-smoke` runs `ffmpeg -version` and `ffprobe -version` in the
  image as the service user. It strips the location from a fixture MP4 and a
  fixture MOV, and decodes a HEIC.
- `smoke.ts` runs `-version` of both on the host's release.

### Measured from the release

Measured on 2026-12-14 from the release's own tarballs, built by
`pnpm release:build` with ffmpeg 9.1 and zlib 1.4. The build ran in the build
container's filesystem, unpacked from `ffmpegBuildContainer`'s digest and set
up by the `Containerfile`'s own step, entered with `proot` on an x64 machine
with no container runtime. It was not run by `build.ts`'s `docker run`. MB is
10⁶ bytes.

| Figure | x64 | arm64 |
| --- | --- | --- |
| `bin/ffmpeg` / `bin/ffprobe` | 7.32 / 7.09 MB | 5.64 / 5.43 MB |
| `ffmpeg/`, unpacked | 14.44 MB | 11.11 MB |
| Tarball growth, gzipped | 5.26 MB (65.61 → 70.87 MB) | 4.90 MB (65.26 → 70.15 MB) |
| `DT_NEEDED` | `libm.so.6`, `libpthread.so.0`, `libc.so.6` | the same |
| Highest `GLIBC_` needed | 2.29 | 2.29 |

The tarball growth compares each tarball with the same one packed again
without `ffmpeg/`, with `build-tarball.ts`'s own `tar` options. The image
unpacks the same files, so ffmpeg adds the unpacked size above to it, and
about the gzipped growth to a pull. The image itself hasn't been built yet,
so its layer is not measured (see [Caveats](#caveats)).

The research build measured 19.4 MB x64 / 14.1 MB arm64 unpacked and
7.0 / 6.5 MB gzipped. The release build is smaller. Use the table above,
not those.

## Reasons

- ffmpeg reads untrusted uploads; a build with only what chat needs has far
  less attack surface than a full one, and is about 15–17 times smaller.
- The tarball and the image keep carrying the same bits, on every supported
  system.
- The pin, the release check and the signature cover it as they cover Node.
- An old-glibc container makes "built against glibc 2.34 or older" true by
  construction, and the release check proves it.

## Alternatives rejected

- **BtbN's prebuilt LGPL static build, pinned by sha256:** about 116 MB (x64)
  / 106 MB (arm64) more per gzipped tarball, and every demuxer and decoder
  exposed. It is the way back if
  the source build proves fragile.
- **The system's ffmpeg:** Fedora and RHEL lack the HEVC decoder, and the
  image would differ from the tarball.
- **The Arm GNU toolchain for arm64:** its glibc is 2.38, too new.

## Caveats

Still to do, as they need a container runtime, real hardware or real files:

- **Not yet run with a container runtime.** The build ran in the build
  container's filesystem under `proot`, not through `build.ts`'s
  `docker run` (see [Measured from the release](#measured-from-the-release)).
  The release's x64 binaries passed the server's media tests. The image build,
  the container smoke test and `tools/load`'s media step under the unit's
  hardening haven't run yet, so the media figures of
  [architecture 0019](../../architecture/decisions/0019-memory-baseline.md)
  and chat 0008 and 0009 still say "not yet measured". The first run on a
  machine with a container runtime does all of this, for x64 and for arm64
  under qemu. On 2026-12-14 the `ffmpegBuildContainer` digest was still
  `debian:bullseye`'s index digest, and the `actions/cache` commit was
  v6.1.0's.
- **A real Pi.** Under qemu the unit's seccomp filters may not be enforced
  ([architecture 0019](../../architecture/decisions/0019-memory-baseline.md)),
  so a run on a real Raspberry Pi must show that ffmpeg and ffprobe work under
  the unit's `SystemCallFilter=@system-service`.
- **Real phone clips.** An iPhone MOV with `mebx` tracks, a Display P3 10-bit
  HEIC, an Android MP4 and an AV1 file, through the strip, poster and decode
  commands.
- **Full-size media samples.** `tools/load`'s media step uses a 4K HEVC MOV,
  a 1080p H.264 MP4 and a 12 MP HEIC, but until pinned downloads are added it
  falls back to small committed fixtures for them. Only the generated 48 MP
  JPEG is full size, so the media figures of
  [chat 0008](../../chat/decisions/0008-video-stripped-and-posters-with-ffmpeg.md#measured-in-the-release)
  and [0009](../../chat/decisions/0009-heic-decoded-by-ffmpeg.md#measured-in-the-release)
  don't hold until then.
