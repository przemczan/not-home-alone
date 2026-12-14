#!/usr/bin/env bash
# Builds the minimal LGPL ffmpeg and ffprobe chat uses for video and HEIC
# (docs/chat/decisions/0008-video-stripped-and-posters-with-ffmpeg.md,
# docs/installation/decisions/0023-bundled-ffmpeg.md):
#
#   FFMPEG_VERSION=… FFMPEG_SHA256=… ZLIB_VERSION=… ZLIB_SHA256=… build-ffmpeg.sh \
#     [--arch x64|arm64] [--sources <folder>] <output folder> [configure options]
#
# The versions and hashes are scripts/release/pins.json's `ffmpeg` and `zlib`. The source tarballs
# are downloaded, or taken from --sources when it holds them, and each is checked against its hash
# before it is unpacked. Static zlib is built first, then ffmpeg with the configure line of
# docs/chat/research/heic-and-video-run.md › "The minimal ffmpeg build"; options after the output
# folder are added to that line.
#
# --arch picks the target, this machine's architecture by default. arm64 on an x64 machine is
# cross-built with the aarch64-linux-gnu- toolchain (gcc-aarch64-linux-gnu); x64 is built only on
# an x64 machine. A release builds both in the build container of scripts/release/ffmpeg/build.ts,
# whose glibc is 2.34 or older.
#
# The output folder gets bin/ffmpeg and bin/ffprobe, stripped, ffmpeg's licence as LICENSE
# (COPYING.LGPLv2.1), zlib's as LICENSE.zlib, and CONFIGURATION.txt: the configure line as run and
# the configuration ffmpeg was built with, as `ffmpeg -buildconf` prints it.
#
# A copy of this script is in .devcontainer/ffmpeg/, kept byte-for-byte equal by
# scripts/release/ffmpeg/devcontainer-copy.test.ts.
set -euo pipefail

readonly FFMPEG_URL="https://ffmpeg.org/releases"
readonly ZLIB_URL="https://zlib.net/fossils"
readonly CROSS_PREFIX_ARM64="aarch64-linux-gnu-"

usage() {
  echo "Usage: FFMPEG_VERSION=… FFMPEG_SHA256=… ZLIB_VERSION=… ZLIB_SHA256=… $0 [--arch x64|arm64] [--sources <folder>] <output folder> [configure options]" >&2
  exit 2
}

require() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "build-ffmpeg: $name is not set" >&2
    usage
  fi
}

host_architecture() {
  case "$(uname -m)" in
    x86_64) echo x64 ;;
    aarch64) echo arm64 ;;
    *) echo "build-ffmpeg: no build for a $(uname -m) machine" >&2; exit 2 ;;
  esac
}

# Puts the tarball in the work folder, from --sources when it is there, else downloaded, and stops
# unless its SHA-256 is the pinned one.
fetch() {
  local url="$1" sha256="$2" name file
  name="$(basename "$url")"
  file="$WORK_DIR/$name"
  if [[ -n "$SOURCES_DIR" && -f "$SOURCES_DIR/$name" ]]; then
    cp "$SOURCES_DIR/$name" "$file"
  else
    curl --fail --silent --show-error --location --output "$file" "$url"
  fi
  if ! echo "$sha256  $file" | sha256sum --check --status; then
    echo "build-ffmpeg: $name doesn't match its pinned SHA-256 $sha256" >&2
    exit 1
  fi
  echo "$file"
}

TARGET_ARCH=""
SOURCES_DIR=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --arch) [[ $# -ge 2 ]] || usage; TARGET_ARCH="$2"; shift 2 ;;
    --sources) [[ $# -ge 2 ]] || usage; SOURCES_DIR="$2"; shift 2 ;;
    --) shift; break ;;
    -*) usage ;;
    *) break ;;
  esac
done
[[ $# -ge 1 ]] || usage
readonly OUTPUT_DIR="$1"
shift
for name in FFMPEG_VERSION FFMPEG_SHA256 ZLIB_VERSION ZLIB_SHA256; do
  require "$name"
done
[[ "$OUTPUT_DIR" == /* ]] || { echo "build-ffmpeg: the output folder must be an absolute path" >&2; exit 2; }

HOST_ARCH="$(host_architecture)"
readonly HOST_ARCH
TARGET_ARCH="${TARGET_ARCH:-$HOST_ARCH}"
readonly TARGET_ARCH SOURCES_DIR

# The cross-build's settings, empty for a native build.
cross_prefix=""
cross_options=()
if [[ "$TARGET_ARCH" != "$HOST_ARCH" ]]; then
  if [[ "$TARGET_ARCH" != arm64 ]]; then
    echo "build-ffmpeg: $TARGET_ARCH is built only on a $TARGET_ARCH machine, not on $HOST_ARCH" >&2
    exit 2
  fi
  cross_prefix="$CROSS_PREFIX_ARM64"
  cross_options=(--enable-cross-compile --cross-prefix="$cross_prefix" --arch=aarch64 --target-os=linux)
fi
readonly cross_prefix cross_options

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
  # zlib's configure takes the cross toolchain from CHOST.
  if [[ -n "$cross_prefix" ]]; then export CHOST="${cross_prefix%-}"; fi
  ./configure --static --prefix="$DEPENDENCIES"
  make -j"$JOBS"
  make install
)

tar -xJf "$ffmpeg_tarball" -C "$WORK_DIR"
(
  cd "$WORK_DIR/ffmpeg-$FFMPEG_VERSION"
  configure=(./configure --prefix="$OUTPUT_DIR"
    "${cross_options[@]}"
    --extra-cflags="-I$DEPENDENCIES/include" --extra-ldflags="-L$DEPENDENCIES/lib"
    --pkg-config-flags=--static
    --disable-autodetect --disable-everything --disable-doc --disable-debug
    --disable-network --disable-ffplay --disable-avdevice
    --enable-ffmpeg --enable-ffprobe --enable-zlib
    --enable-protocol=file,pipe
    --enable-demuxer=mov,matroska,image2,image2pipe,png_pipe
    --enable-muxer=mov,mp4,matroska,webm,image2,image2pipe,md5,null
    --enable-decoder=hevc,h264,vp9,vp8,png
    --enable-parser=hevc,h264,vp9,vp8,aac,opus
    --enable-encoder=png
    --enable-filter=buffer,buffersink,abuffer,abuffersink,null,anull,format,aformat,scale,crop,transpose,hflip,vflip,rotate,xstack,setsar,trim,atrim
    --enable-swscale
    "$@")
  "${configure[@]}"
  make -j"$JOBS"
  "${cross_prefix}strip" ffmpeg ffprobe
  install -D --mode=0755 --target-directory="$OUTPUT_DIR/bin" ffmpeg ffprobe
  install -D --mode=0644 COPYING.LGPLv2.1 "$OUTPUT_DIR/LICENSE"
  install -D --mode=0644 "$WORK_DIR/zlib-$ZLIB_VERSION/LICENSE" "$OUTPUT_DIR/LICENSE.zlib"
  # The configuration `ffmpeg -buildconf` prints, read from config.h, as a cross-built ffmpeg can't
  # run here.
  {
    echo "ffmpeg $FFMPEG_VERSION for linux-$TARGET_ARCH, with static zlib $ZLIB_VERSION."
    echo
    echo "Configure line:"
    printf '%q ' "${configure[@]}"
    echo
    echo
    echo "Build configuration (ffmpeg -buildconf):"
    sed -n 's/^#define FFMPEG_CONFIGURATION "\(.*\)"$/\1/p' config.h | tr ' ' '\n' | sed '/^$/d; s/^/  /'
  } > "$WORK_DIR/CONFIGURATION.txt"
  install -D --mode=0644 "$WORK_DIR/CONFIGURATION.txt" "$OUTPUT_DIR/CONFIGURATION.txt"
)

echo "build-ffmpeg: built ffmpeg $FFMPEG_VERSION for $TARGET_ARCH into $OUTPUT_DIR"
