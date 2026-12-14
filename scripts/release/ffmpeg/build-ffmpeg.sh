#!/usr/bin/env bash
# Builds the minimal LGPL ffmpeg and ffprobe chat uses for video and HEIC
# (docs/chat/decisions/0008-video-stripped-and-posters-with-ffmpeg.md,
# docs/installation/decisions/0023-bundled-ffmpeg.md) for this machine's architecture:
#
#   FFMPEG_VERSION=… FFMPEG_SHA256=… ZLIB_VERSION=… ZLIB_SHA256=… build-ffmpeg.sh <output folder> [configure options]
#
# The versions and hashes are scripts/release/pins.json's `ffmpeg` and `zlib`. Each source tarball
# is checked against its hash before it is unpacked. Static zlib is built first, then ffmpeg with
# the configure line of docs/chat/research/heic-and-video-run.md › "The minimal ffmpeg build";
# options after the output folder are added to that line (a cross-build's, for example). The
# output folder gets bin/ffmpeg and bin/ffprobe, stripped.
#
# A copy of this script is in .devcontainer/ffmpeg/, kept byte-for-byte equal by
# scripts/release/ffmpeg/devcontainer-copy.test.ts.
set -euo pipefail

readonly FFMPEG_URL="https://ffmpeg.org/releases"
readonly ZLIB_URL="https://zlib.net/fossils"

usage() {
  echo "Usage: FFMPEG_VERSION=… FFMPEG_SHA256=… ZLIB_VERSION=… ZLIB_SHA256=… $0 <output folder> [configure options]" >&2
  exit 2
}

require() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "build-ffmpeg: $name is not set" >&2
    usage
  fi
}

# Downloads a tarball into the work folder and stops unless its SHA-256 is the pinned one.
fetch() {
  local url="$1" sha256="$2" file
  file="$WORK_DIR/$(basename "$url")"
  curl --fail --silent --show-error --location --output "$file" "$url"
  if ! echo "$sha256  $file" | sha256sum --check --status; then
    echo "build-ffmpeg: $(basename "$url") doesn't match its pinned SHA-256 $sha256" >&2
    exit 1
  fi
  echo "$file"
}

[[ $# -ge 1 ]] || usage
readonly OUTPUT_DIR="$1"
shift
for name in FFMPEG_VERSION FFMPEG_SHA256 ZLIB_VERSION ZLIB_SHA256; do
  require "$name"
done
[[ "$OUTPUT_DIR" == /* ]] || { echo "build-ffmpeg: the output folder must be an absolute path" >&2; exit 2; }

WORK_DIR="$(mktemp -d)"
readonly WORK_DIR
trap 'rm -rf "$WORK_DIR"' EXIT
# zlib's headers and static library, only for linking ffmpeg.
readonly DEPENDENCIES="$WORK_DIR/dependencies"
JOBS="$(nproc)"
readonly JOBS

zlib_tarball="$(fetch "$ZLIB_URL/zlib-$ZLIB_VERSION.tar.gz" "$ZLIB_SHA256")"
ffmpeg_tarball="$(fetch "$FFMPEG_URL/ffmpeg-$FFMPEG_VERSION.tar.xz" "$FFMPEG_SHA256")"

tar -xzf "$zlib_tarball" -C "$WORK_DIR"
(
  cd "$WORK_DIR/zlib-$ZLIB_VERSION"
  ./configure --static --prefix="$DEPENDENCIES"
  make -j"$JOBS"
  make install
)

tar -xJf "$ffmpeg_tarball" -C "$WORK_DIR"
(
  cd "$WORK_DIR/ffmpeg-$FFMPEG_VERSION"
  ./configure --prefix="$OUTPUT_DIR" \
    --extra-cflags="-I$DEPENDENCIES/include" --extra-ldflags="-L$DEPENDENCIES/lib" \
    --pkg-config-flags=--static \
    --disable-autodetect --disable-everything --disable-doc --disable-debug \
    --disable-network --disable-ffplay --disable-avdevice \
    --enable-ffmpeg --enable-ffprobe --enable-zlib \
    --enable-protocol=file,pipe \
    --enable-demuxer=mov,matroska,image2,image2pipe,png_pipe \
    --enable-muxer=mov,mp4,matroska,webm,image2,image2pipe,md5,null \
    --enable-decoder=hevc,h264,vp9,vp8,png \
    --enable-parser=hevc,h264,vp9,vp8,aac,opus \
    --enable-encoder=png \
    --enable-filter=buffer,buffersink,abuffer,abuffersink,null,anull,format,aformat,scale,crop,transpose,hflip,vflip,rotate,xstack,setsar,trim,atrim \
    --enable-swscale \
    "$@"
  make -j"$JOBS"
  "${STRIP:-strip}" ffmpeg ffprobe
  install -D --mode=0755 --target-directory="$OUTPUT_DIR/bin" ffmpeg ffprobe
)

echo "build-ffmpeg: built ffmpeg $FFMPEG_VERSION into $OUTPUT_DIR/bin"
