# HEIC and video run

How [chat 0008](../decisions/0008-video-stripped-and-posters-with-ffmpeg.md)
and [chat 0009](../decisions/0009-heic-decoded-by-ffmpeg.md) were found on
2026-12-14, how to repeat it, and every figure. Everything ran natively on
x64. arm64 was shown from the builds' own contents and a cross-build's sizes,
never run. **No figure comes from a Raspberry Pi.**

Each figure says how it was got:

- **native x64:** run on the machine below, not capped, not a Pi;
- **from the build:** read from a package's or binary's own files, not run;
- **from the package index:** computed from Debian's `Packages.xz`, not built;
- **Podman, by the user:** the optional block at the end, not run yet.

## Environment

| | |
| --- | --- |
| Machine | the Task's devcontainer: AMD Ryzen 7 8845HS, 10 CPUs, 11.7 GiB, LXC on Proxmox, kernel 7.0.14-30-pve |
| System | Ubuntu 24.04.5 LTS, glibc 2.39 |
| Node for the probes | v22.23.4, the system's (the release bundles 24.24.0; sharp's native code is the same) |
| sharp | 0.35.6 from `apps/server`, `cache(false)`, `concurrency(1)`, as `sharp-avatar-processor.ts` |
| Podman | not available here ([tools/load](../../../tools/load/README.md) needs it) |
| arm64 | no emulator, no Pi: nothing ran on arm64 |

## Binaries and packages

| What | Version | sha256 | Used for |
| --- | --- | --- | --- |
| `@img/sharp-libvips-linux-x64` | 1.3.5 (`npm pack`) | `608d489355053a22215a3f6cf0f5741f907c3b5ff38b7fb5c9f4e84e8298e008` | HEIC, x64 components |
| `@img/sharp-libvips-linux-arm64` | 1.3.5 (`npm pack`) | `f84ec2e063e030d8aaa223f6461b01788544a8aac4b989d7e33b0c6e3797bc1b` | HEIC, arm64 components |
| ffmpeg source | `ffmpeg-9.1.tar.xz`, ffmpeg.org | `1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433` | the minimal build |
| zlib source | `zlib-1.4.tar.gz`, zlib.net | `02dd159783677a749c04adbdd02b55b8a2bcc7e054f51b76b549199a916ad584` | static zlib (PNG) |
| nasm source | 2.16.03, nasm.us | `1412a1c760bbd05db026b6c0d1657affd6631cd0a63cddb6f73cc6d4aa616148` | x64 assembly |
| Arm GNU toolchain | 14.2.rel1, x86_64 host, `aarch64-none-linux-gnu` | `47aeefc02b0ee39f6d4d1812110952975542d365872a7474b5306924bca4faa1` | the arm64 cross-build |
| Minimal `ffmpeg`, x64 | 9.1, built here | `45efd3a9e2114af5c01c8ec6924759e1f7eb38bd04ca954fd397abb1bcdf5f59` | every test |
| Minimal `ffprobe`, x64 | 9.1, built here | `b94857552e85d711dfd2ca698f09fe6a108acf5c6e015688ab7126a93e4613e7` | every test |
| Minimal `ffmpeg`, arm64 | 9.1, cross-built here | `e9ef4cc18e39502d00e75c27f921b235b205924b010254f77dd3a358147c98da` | size only |
| Minimal `ffprobe`, arm64 | 9.1, cross-built here | `622938235b1f1e234db4ce4a77575b72956c733e6f7e2bb08c5341710d4d2e1c` | size only |
| BtbN `linux64-lgpl` | `autobuild-2026-12-13-12-49`, n9.1-34-g0cad0744d7 | `cc46500ef0d6115d06a3d46c30fd21a13be7047bed8b55f8a9ead57f8d7b0618` | comparison |
| BtbN `linuxarm64-lgpl` | same | `66e892b3f7dd4f3da02f30a6f80e4647e98397605edeeca146906f73233a5613` | comparison, size only |
| BtbN `linux64-gpl` | same | `85fe1aff1d298766e24235d5d1a921a2d304801c5892570e7f49efc0434a7a17` | making samples only (libx265, libx264, libvpx) |
| ExifTool | Image-ExifTool 13.68, SourceForge | `5924f8d1c12f1ac2327eaa0fc59516506d3ae14fdaf5e691b025a0946c2453ef` | metadata before and after |
| pillow-heif | 1.9.0 (pillow 13.0.0), pip `--target` | wheel as pip fetched it | reference HEIF decoder (libheif + libde265) |
| Debian trixie `main` index, amd64 | 13.8, 2026-11-21 | `be3d7d96a040eda0505c1808cccc67f183bbc05dff0842c50f88e6c396557412` | sizes from the package index |
| Debian trixie `main` index, arm64 | same | `5b9a010e6730e4019e90fcb81c92ad59f061955890d691b7d111637d3f8d3dab` | same |
| trixie-security index, amd64 | 2026-12-14 | `437e8cbd4e5a056a943f0ab398d239bae58fc53c2d1e2bffd83c9410a666cddf` | same |
| trixie-security index, arm64 | 2026-12-14 | `ae578db666998c7d59c520428d5de9298411f8f42c7743ed73e2e00c224cceee` | same |

BtbN's builds came from `https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-13-12-49/ffmpeg-n9.1-34-g0cad0744d7-<linux64|linuxarm64>-<lgpl|gpl>-9.1.tar.xz`.
`file` and `ldd`: every ffmpeg here is a stripped PIE ELF that links only to
glibc (`libc`, `libm`; BtbN's also `libdl`, `librt`, `libpthread`,
`libmvec`, `libgcc_s`, `libresolv`).

## Samples

None is committed. Each is fetched or made again by the commands below.

| Sample | What it is | sha256 |
| --- | --- | --- |
| `image1.heic` | 3992×2992, a 48-tile grid (8×6 tiles of 512 px, coded 4096×3072), Exif, sRGB ICC, from `tigranbs/test-heic-images` | `335699d7ba7b4b4581aed0d995aefa57ef1e6771b66595719768cd313fa2430c` |
| `grid-gps-rot.heic` | `image1.heic` plus GPS 52.2297 N 21.0122 E, Make Apple, Model iPhone 15, Exif Orientation 6, by ExifTool | `ac5da7edb891ddce6ba3c83a00f54a24226b326a414064e3f0f3ec90ca00f820` |
| `example.heic`, `example.avif` | libheif's `examples/` | `7f8b363e4936c0666a25f64f3a92fda10bd8e5453be4592530b65a55dd98f3f2`, `54a0dc31d02b6f5d9d4b66027d4787861b7af15ffd8fab8eab963d10c5411469` |
| `1.heic` | heic2any's `demo/1.heic` | `645877c52c5c656e2004b38f9520e717bbc6670541a56c098b9b7f78de496e8f` |
| Nokia `C002 C005 C006 C016 C021 C024 C034 C039 C042 C052 MIAF001 MIAF004 MIAF007` | `nokiatech/heif_conformance`, `conformance_files/`; C024 a grid, C039 `irot`, C042 `imir`, MIAF007 both | as fetched |
| `sample-4k-hevc.mov` | 3840×2160 30 fps HEVC (`hvc1`) + AAC, 15 s, Apple keys: ISO6709 `+52.2297+021.0122+100.000/`, make, model, creation time; display rotation 90 | `8ab9f92a3646e53579a369199b831d9b9dcbf12b4e99d43815bde4a2f37b7ae0` |
| `sample-1080p-h264.mp4` | 1920×1080 30 fps H.264 + AAC, 15 s, `location` (written as 3GPP `loci`), make, model, creation time | `67458c8ef214827331c1e8d9c31638ce884c1645f4ae56feeb98120a3a3dd8af` |
| `sample-720p-vp9.webm` | 1280×720 VP9 + Opus, 3 s, Matroska `Location` and date | made again by the command |
| `photo-48mp.jpg` | 8000×6000 JPEG with noise, 36 MB, the baseline image job | `b2868af43978149ea921753b804f2aa90dba60a5930f16f79e2fcdb9675fd93e` |

The made videos depend on the encoder build, so their hashes differ when
remade. Before testing, ExifTool (`-a -G1 -ee`) showed the location in each:
`[Keys] GPSCoordinates` in the MOV, `[UserData] LocationInformation` in the
MP4, `[Matroska] Location` in the WebM. ffprobe showed the same as format tags.

```sh
# Set once: G = the BtbN GPL build's bin folder (samples only), M = the minimal build's,
# ET = "perl Image-ExifTool-13.68/exiftool".
$G/ffmpeg -f lavfi -i testsrc2=size=3840x2160:rate=30 -f lavfi -i sine -t 15 \
  -c:v libx265 -tag:v hvc1 -c:a aac \
  -metadata "com.apple.quicktime.location.ISO6709=+52.2297+021.0122+100.000/" \
  -metadata creation_time=2026-12-01T10:00:00Z \
  -metadata "com.apple.quicktime.make=Apple" -metadata "com.apple.quicktime.model=iPhone 15" \
  -movflags use_metadata_tags raw-4k.mov
# `-metadata:s:v rotate=90` no longer sets the rotation in ffmpeg 7+; set it on a stream copy:
$G/ffmpeg -display_rotation:v:0 90 -i raw-4k.mov -map 0 -c copy -map_metadata 0 \
  -movflags use_metadata_tags sample-4k-hevc.mov
$G/ffmpeg -f lavfi -i testsrc2=size=1920x1080:rate=30 -f lavfi -i sine -t 15 -c:v libx264 -c:a aac \
  -metadata location=+52.2297+021.0122/ -metadata creation_time=2026-12-01T10:00:00Z \
  -metadata make=samsung -metadata model=SM-S921B sample-1080p-h264.mp4
$G/ffmpeg -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine -t 3 \
  -c:v libvpx-vp9 -b:v 1M -c:a libopus -metadata location=+52.2297+021.0122/ \
  -metadata creation_time=2026-12-01T10:00:00Z sample-720p-vp9.webm
$G/ffmpeg -f lavfi -i "testsrc2=size=8000x6000,noise=alls=40:allf=t" -frames:v 1 -q:v 2 photo-48mp.jpg
$ET -o grid-gps-rot.heic -GPSLatitude=52.2297 -GPSLatitudeRef=N -GPSLongitude=21.0122 \
  -GPSLongitudeRef=E -Orientation#=6 -Make=Apple -Model="iPhone 15" image1.heic
```

ExifTool 13.68 can't write a HEIF `irot` (`-QuickTime:Rotation` wrote
nothing), so rotation was tested on Nokia's `irot`/`imir` files instead.

## HEIC with the shipped sharp

**x64, native.** `sharp.versions` lists `heif 1.23.7`, `vips 8.18.8`, `aom
3.15.3` and no HEVC decoder; `sharp.format.heif.input.fileSuffix` is
`[".avif"]`. The test script below decoded `example.avif` (400×267) and failed
on every HEIC:

```text
heif: Error while loading plugin: Support for this compression format has not been built in: HEVC (a suitable decoder plugin is libde265) (11.6003)
```

Each failure was preceded by `bad seek to <n>` lines.

**arm64, from the build.** `npm pack` of both `@img/sharp-libvips-linux-*`
1.3.5 into their own folders: their `versions.json` are identical, and in
both `lib/libvips-cpp.so.8.18.8` the only `de265` string is that error's
"libde265" hint. Neither holds `x265` or `de265_new_decoder`. The same
components without an HEVC decoder give the same answer on arm64.

**System libvips.** sharp 0.35.6 requires libvips `>=8.18.8`
(`package.json` › `config.libvips`). Debian trixie has `libvips42t64`
8.16.1-1+deb13u2, too old. Using a system libvips would also mean building
sharp from source with a compiler and installing `libheif-plugin-libde265`
(1.23.6-2~deb13u1). The tarball couldn't count on either on Fedora or RHEL,
and RHEL has no HEVC plugin without third-party repositories.

```js
// sharp-try.mjs: SERVER_DIR=<repo>/apps/server node sharp-try.mjs <width> <file|-> ...
import { createRequire } from "node:module";
const sharp = createRequire(process.env.SERVER_DIR + "/package.json")("sharp");
sharp.cache(false);
sharp.concurrency(1);
const [width, ...files] = process.argv.slice(2);
for (const file of files) {
  try {
    const input = file === "-" ? Buffer.from(await new Response(process.stdin).arrayBuffer()) : file;
    const { info } = await sharp(input).autoOrient().resize(Number(width)).withIccProfile("srgb").jpeg()
      .toBuffer({ resolveWithObject: true });
    console.log("OK  ", file, `${info.width}x${info.height}`);
  } catch (error) {
    console.log("FAIL", file, JSON.stringify(error.message));
  }
}
```

## The minimal ffmpeg build

Configured with no `--enable-gpl` and no `--enable-nonfree`. configure says
`License: LGPL version 2.1 or later`, external libraries `iconv` (glibc's) and
`zlib`. x64 was built with the host's gcc and nasm; arm64 was cross-built
with the Arm toolchain, adding `--enable-cross-compile
--cross-prefix=aarch64-none-linux-gnu- --arch=aarch64 --target-os=linux`.
Both were `strip`ped.

```sh
# zlib first: ./configure --static --prefix=$PREFIX && make && make install
./configure --prefix=$PREFIX \
  --extra-cflags="-I$PREFIX/include" --extra-ldflags="-L$PREFIX/lib" \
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
  --enable-swscale
make -j"$(nproc)" && strip ffmpeg ffprobe
```

The filters are the ones the ffmpeg CLI inserts by itself
(`fftools/ffmpeg_filter.c`, `ffmpeg_demux.c`): `crop`, `transpose`, `hflip`,
`vflip` and `rotate` for autorotation, `xstack` for a HEIF tile grid, and
`scale` and `format`. The md5 muxer is only for the checks. The png decoder is
for reading the build's own PNGs back.

The newest glibc symbol each binary needs, by `strings | grep GLIBC_`:
`GLIBC_2.35` on x64 (built on glibc 2.39) and `GLIBC_2.38` on arm64 (the
toolchain's glibc). Both are newer than RHEL 9's 2.34, so the release build
must run against an older glibc ([installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md)).

## Video: stripping without re-encoding

```sh
$M/ffmpeg -v error -y -i "$IN" -map 0:v -map 0:a? -c copy \
  -map_metadata -1 -map_metadata:s:v -1 -map_metadata:s:a -1 -map_chapters -1 \
  -movflags +faststart -fflags +bitexact "$OUT"
# then:
$M/ffprobe -v error -show_entries format_tags:stream_tags:stream_side_data=rotation -of json=c=1 "$OUT"
$ET -a -G1 -ee -s "$OUT" | grep -i -E "gps|6709|location|make|model|creat|date|encoder|handler|rotation|matrix|software"
grep -c -a -E '52\.229|\+52\.2' "$OUT"
for s in v a; do $M/ffmpeg -v error -i "$IN" -map 0:$s -c copy -f md5 -; $M/ffmpeg -v error -i "$OUT" -map 0:$s -c copy -f md5 -; done
```

| Sample | Location, make, model, creation time after (ExifTool, ffprobe) | Coordinates in the file | Video md5 before = after | Audio md5 before = after | Rotation |
| --- | --- | --- | --- | --- | --- |
| 4K HEVC MOV | none; QuickTime dates `0000:00:00 00:00:00` | 0 | `7098c57608ab6a8bbb06e40b7ee6cda3`, same | `39416768cea1d632416ed6e738aa7e2f`, same | kept: track matrix `0 -1 0 1 0 0 0 0 1`, ffprobe `rotation 90` |
| 1080p H.264 MP4 | none; dates zeroed | 0 | `c64d883ffb7995489bc57b13db5facef`, same | `39416768cea1d632416ed6e738aa7e2f`, same | none before, none after |
| 720p VP9 WebM | none (`Location` and date gone) | 0 | `92c5c9b303bfa6beedc6edb0347beec3`, same | `480e71caedcedc4d02ffe299da7440ad`, same | none before, none after |

What survives: the generic `handler_name` (`VideoHandler`, `SoundHandler`),
`vendor_id` `FFMP`, an empty Apple `meta` handler in the MP4, `encoder: Lavf`
and per-stream `DURATION` in the WebM, and anything inside the coded streams
themselves (here x264's and x265's settings SEI), which stream copy keeps by
design. Sizes changed by a few hundred bytes (32,946,561 → 32,946,118;
12,116,774 → 12,116,702; 335,099 → 334,914). BtbN's LGPL build gave a
byte-identical 4K output.

## Video: poster frame

```sh
$M/ffmpeg -v error -threads 1 -ss 1 -i "$IN" -frames:v 1 \
  -vf scale=1600:1600:force_original_aspect_ratio=decrease:force_divisible_by=2 \
  -filter_threads 1 -threads 1 -c:v png -f image2 pipe:1 \
  | node sharp-try.mjs 400 -
```

The 4K MOV with rotation 90 gave a 900×1600 portrait PNG, turned by the
display matrix (checked by looking at it). The 1080p MP4 gave 1600×900. sharp
then made 400×711 and 400×225. Outputs were byte-identical to BtbN's.
`-threads 2` made the same frames.

## HEIC through ffmpeg

```sh
$M/ffmpeg -v error -threads 1 -i in.heic -frames:v 1 -filter_threads 1 -threads 1 \
  -c:v png -compression_level 1 -f image2 pipe:1 | node sharp-try.mjs 1600 -
```

Compared with libheif (pillow-heif), which applies `irot`, `imir` and grids:

```python
# heif-reference.py: python3 -I heif-reference.py <pillow-heif dir> <file.heic> <ffmpeg.png>
import sys
sys.path.append(sys.argv.pop(1))
from PIL import Image, ImageChops, ImageStat
from pillow_heif import register_heif_opener
register_heif_opener()
reference = Image.open(sys.argv[1]).convert("RGB")
decoded = Image.open(sys.argv[2]).convert("RGB")
print(reference.size, decoded.size,
      ImageStat.Stat(ImageChops.difference(reference, decoded)).mean if reference.size == decoded.size else "SIZE DIFFERS")
```

| File | libheif | ffmpeg | Mean difference per channel (of 255) |
| --- | --- | --- | --- |
| `grid-gps-rot.heic` (48 tiles) | 3992×2992 | 3992×2992 | 0.51, 1.04, 0.47 |
| `example.heic` | 1280×854 | 1280×854 | 1.45, 1.97, 1.45 |
| `1.heic` | 1440×960 | 1440×960 | 1.45, 1.79, 1.03 |
| C002, C006, C016, C021, C024 (grid), C042 (`imir`), C052, MIAF001, MIAF004 | 1280×720 | 1280×720 | 1.46, 1.83, 1.35 each |
| MIAF007 (`irot` + `imir`) | 360×640 | 360×640 | 1.56, 1.71, 1.37 |
| C005 | 1280×720 | 128×72 | its `pitm` names the 128×72 item, and ffmpeg follows `pitm` |
| C034, C039 | refused by libheif itself | – | – |

- **The whole picture:** a grid comes out whole and cropped to its output
  size, not as one tile.
- **The right way up:** `irot` and `imir` are applied. An Exif Orientation
  inside a HEIF is dropped, not applied, which the HEIF rules expect (the
  item properties carry the rotation).
- **Colour profile:** kept as an `iCCP` chunk (`sRGB IEC61966-2.1` here). The
  PNG also carries the Exif, GPS included, in an `eXIf` chunk; sharp writes
  no metadata unless asked, so its copies carry none.
- **sharp's copies:** 400×300 and 1600×1199 from the 12 MP decode.
- **`-compression_level 1`:** 0.45 s instead of 2.1 s at the default level,
  at the same peak memory (0 is 0.16 s but 150.5 MiB).

## Memory

Peak RSS of one child process, from `wait4()`'s `ru_maxrss`, the largest of
three runs. Native x64, not capped, not a Pi.

```python
# peak.py: python3 -I peak.py <runs> <label> -- <command>...   (stdout to /dev/null)
import os, subprocess, sys
separator = sys.argv.index("--")
peaks = []
for _ in range(int(sys.argv[1])):
    child = subprocess.Popen(sys.argv[separator + 1:], stdout=subprocess.DEVNULL)
    _, status, usage = os.wait4(child.pid, 0)
    assert status == 0
    peaks.append(usage.ru_maxrss / 1024)
print(sys.argv[2], f"peak {max(peaks):.1f} MiB", peaks)
```

| Job (child process) | Minimal build | BtbN LGPL build | Wall time, minimal |
| --- | --- | --- | --- |
| Strip 4K HEVC MOV | 10.9 MiB | 33.4 MiB | 0.03 s |
| Strip 1080p H.264 MP4 | 12.1 MiB | 37.8 MiB | 0.02 s |
| Poster 4K HEVC, `-threads 1` | 164.3 MiB | 191.0 MiB | 0.53 s |
| Poster 4K HEVC, `-threads 2` | 184.1 MiB | 211.0 MiB | 0.35 s |
| Poster 1080p H.264, `-threads 1` | 46.9 MiB | 74.3 MiB | 0.15 s |
| Poster 1080p H.264, `-threads 2` | 55.1 MiB | 82.6 MiB | 0.11 s |
| ffprobe, either video | 11.1–11.8 MiB | 32.9–37.1 MiB | ≤ 0.01 s |
| HEIC 48-tile grid, `-threads 1`, default PNG level | 134.4 MiB | 173.6 MiB | 2.10 s |
| HEIC 48-tile grid, `-threads 2`, default PNG level | 142.0 MiB | 183.0 MiB | 2.11 s |
| HEIC 48-tile grid, `-threads 1`, `-compression_level 1` | 133.0 MiB | – | 0.45 s |

| sharp job, in a Node process | Peak RSS | Above Node with sharp loaded |
| --- | --- | --- |
| Node + sharp loaded, no job | 62.9 MiB | – |
| 48 MP JPEG → 1600 px | 119.3 MiB | +56.4 MiB |
| 48 MP JPEG → 400 px | 104.0 MiB | +41.1 MiB |
| HEIC's 12 MP PNG → 1600 px | 93.7 MiB | +30.8 MiB |
| HEIC's 12 MP PNG → 400 px | 86.8 MiB | +23.9 MiB |
| 4K poster PNG (900×1600) → 400 px | 70.6 MiB | +7.7 MiB |

The full-resolution JPEG original of a HEIC wasn't measured; the chat build
measures it.

## Size

| Route | x64 | arm64 | How |
| --- | --- | --- | --- |
| Minimal build, `ffmpeg` + `ffprobe` unpacked | 9,816,344 + 9,578,704 B = 19.4 MB | 7,146,824 + 6,950,048 B = 14.1 MB | from the build |
| Minimal build, `gzip -9` of each | 3,565,464 + 3,444,137 B = 7.0 MB | 3,311,385 + 3,200,006 B = 6.5 MB | from the build |
| BtbN LGPL, `ffmpeg` + `ffprobe` unpacked | 146,154,000 + 145,908,176 B = 292.1 MB | 121,894,384 + 121,631,984 B = 243.5 MB | from the build |
| BtbN LGPL, `gzip -9` of both | 123.0 MB | 112.7 MB | from the build |
| BtbN LGPL, `.tar.xz` download | 58,594,216 B | 50,394,976 B | from the build |
| Debian `ffmpeg` 7:7.1.5-0+deb13u1, `--no-install-recommends` | +444.0 MiB, 204 packages (libllvm19 123.7, mesa-libgallium 40.6) | +408.8 MiB, 201 packages | from the package index |
| … plus `libheif-plugin-libde265` | +447.3 MiB | +411.9 MiB | from the package index |
| Debian `libvips42t64` + `libheif-plugin-libde265` | +125.9 MiB | +130.2 MiB | from the package index |

The package-index sums start from the 0019 stand-in: every `Priority:
required` package of trixie, plus `apt`, `systemd`, `systemd-sysv`, `dbus`,
`ca-certificates` and `procps`. They follow `Depends` and `Pre-Depends`,
taking the first alternative unless one is already there, and no
`Recommends`, and add up `Installed-Size`:

```python
# apt-size.py: python3 -I apt-size.py security-<arch>.xz trixie-<arch>.xz -- ffmpeg
import lzma, re, sys
sep = sys.argv.index("--")
pkgs = {}
for path in sys.argv[1:sep]:
    for stanza in lzma.open(path, "rt").read().split("\n\n"):
        f = dict(re.findall(r"^([\w-]+): (.*)$", stanza, re.M))
        if "Package" in f: pkgs[f["Package"]] = f   # as run: the later index wins
prov = {}
for n, f in pkgs.items():
    for e in f.get("Provides", "").split(","):
        if e.strip(): prov.setdefault(e.strip().split(" ")[0], []).append(n)
def install(roots, have):
    added, queue = [], list(roots)
    while queue:
        n = queue.pop()
        if n in have: continue
        if n not in pkgs:
            if any(p in have for p in prov.get(n, [])): continue
            n = prov[n][0]
            if n in have: continue
        have.add(n); added.append(n)
        for key in ("Pre-Depends", "Depends"):
            for group in pkgs[n].get(key, "").split(","):
                alts = [re.sub(r"[ (:].*", "", a.strip()) for a in group.split("|") if a.strip()]
                if alts and not any(a in have or any(p in have for p in prov.get(a, [])) for a in alts):
                    queue.append(alts[0])
    return added
have = set()
install([n for n, f in pkgs.items() if f.get("Priority") == "required"]
        + ["apt", "systemd", "systemd-sysv", "dbus", "ca-certificates", "procps"], have)
added = install(sys.argv[sep + 1:], have)
print(len(added), sum(int(pkgs[n].get("Installed-Size", 0)) for n in added) / 1024, "MiB")
```

Index URLs: `https://deb.debian.org/debian/dists/trixie/main/binary-<arch>/Packages.xz`
and `https://security.debian.org/debian-security/dists/trixie-security/main/binary-<arch>/Packages.xz`.

**Distribution ffmpeg for the tarball:** Fedora ships `ffmpeg-free`, and RHEL
has no ffmpeg without RPM Fusion; neither has the HEVC decoder. This comes
from the distributions' packaging and wasn't tested here.

## Optional: Podman, by the user

Not run. On the machine of the 0019 run, after `run-baseline.sh <arch>` has
built `localhost/nothomealone-baseline:<arch>`, this gives the image's growth
with the minimal build. Put `ffmpeg` and `ffprobe` of that architecture in an
empty folder first:

```sh
cat > Containerfile.ffmpeg <<'EOF'
ARG ARCH
FROM localhost/nothomealone-baseline:${ARCH}
# Any folder will do: only the size counts. A release puts them in <version>/ffmpeg/bin/.
COPY ffmpeg ffprobe /opt/nothomealone/ffmpeg/bin/
EOF
podman build --build-arg ARCH=x64 -t nothomealone-ffmpeg:x64 -f Containerfile.ffmpeg .
podman image inspect --format '{{.Size}}' localhost/nothomealone-baseline:x64 nothomealone-ffmpeg:x64
```

## Caveats

- **Not a Pi, and arm64 not run.** Every memory figure is native x64. The
  arm64 binaries were cross-built for their size only. RSS under qemu would
  include the emulator ([architecture 0019](../../architecture/decisions/0019-memory-baseline.md)),
  so it wasn't tried. The decoder's frame buffers are the same size on arm64,
  so its peaks are expected to be close; the real-Pi run measures them.
- **Synthetic samples.** The videos are lavfi test patterns. They miss what
  real iPhone and Android files carry: Apple's `mebx` timed-metadata tracks
  (which `-map 0:v -map 0:a?` leaves out anyway), Display P3, Dolby Vision,
  HDR, `irot` written by Apple, gain maps. The HEIC grid is a real camera
  file, but its GPS and make were added by ExifTool.
- **The release's build will differ.** It targets an older glibc, so its
  sizes may differ slightly from these.
- **Containers not tried:** AVI and others outside the mov and matroska
  demuxers, and 3GP, which the mov demuxer reads. AV1 and ProRes weren't
  tried for stream copy.
