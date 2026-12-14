# Media test fixtures

Small media files with known location, make/model, time, rotation and colour
profile, for the server's media tests. All are under 30 KB. Each was made once
with full tools; the minimal ffmpeg the server ships cannot encode video or
HEIC, so do not try to remake them with it. Remaking gives different bytes
(encoder output varies), so the hashes below are of the committed files.

All carry the position 52.2297 N, 21.0122 E (Warsaw), and the time
2026-12-01 10:00:00 UTC.

| File                             | Coded size | Displayed size | Rotation                                                                                     | Metadata                                                                                                                                                                                                                                                        |
| -------------------------------- | ---------- | -------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `video-hevc-rotated.mov`         | 320x180    | 180x320        | display matrix 90 (ffprobe `rotation=90`; ExifTool `Rotation 270`, its clockwise convention) | HEVC `hvc1` + AAC, 2 s. Keys: `com.apple.quicktime.location.ISO6709=+52.2297+021.0122+100.000/`, make `Apple`, model `iPhone 15`, creation time. The mvhd/tkhd dates are zero; the time is in the Keys creation time only.                                      |
| `video-h264-loci.mp4`            | 320x180    | 320x180        | none                                                                                         | H.264 + AAC, 2 s. 3GPP `loci` box (Lat 52.22969, Lon 21.01219), UserData make `samsung`, model `SM-S921B`, creation time 2026-12-01T10:00:00Z in mvhd and the tracks. ffprobe shows `location`, `make`, `model` format tags.                                    |
| `video-vp9-location.webm`        | 320x180    | 320x180        | none                                                                                         | VP9 + Opus, 2 s. Matroska `Location` tag `+52.2297+021.0122/`, `DateUTC` 2026-12-01 10:00:00 (ffprobe `creation_time`).                                                                                                                                         |
| `photo-gps-icc.heic`             | 320x240    | 240x320        | `irot` = 1 (90 degrees anticlockwise)                                                        | HEVC HEIC, one coded image (no grid). Exif: GPS 52.2297 N 21.0122 E, make `Apple`, model `iPhone 15`, DateTimeOriginal 2026:12:01 10:00:00, no Exif Orientation. ICC: 588-byte sRGB ("sRGB built-in", Little CMS). A decoder that applies `irot` gives 240x320. |
| `photo-orientation6-gps-icc.jpg` | 320x240    | 240x320        | Exif Orientation 6 (rotate 90 clockwise)                                                     | JPEG of the testsrc2 pattern. Exif: GPS, make `Apple`, model `iPhone 15`, DateTimeOriginal as above. ICC: the same sRGB profile.                                                                                                                                |

The pictures are ffmpeg's `testsrc2` pattern, which is not symmetric, so a
wrong rotation is visible. There is no grid HEIC: pillow-heif/x265 writes one
coded image and a 320x240 picture does not need tiles.

## Tools

| Tool                                                                        | Version                                           | Source                                                                                                                                 | sha256                                                             |
| --------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| BtbN ffmpeg/ffprobe, `linux64-gpl` (libx265, libx264, libvpx, libopus, aac) | `n9.1-34-g0cad0744d7`, autobuild-2026-12-13-12-49 | `https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-12-13-12-49/ffmpeg-n9.1-34-g0cad0744d7-linux64-gpl-9.1.tar.xz` | `85fe1aff1d298766e24235d5d1a921a2d304801c5892570e7f49efc0434a7a17` |
| ExifTool                                                                    | Image-ExifTool 13.68                              | `https://sourceforge.net/projects/exiftool/files/Image-ExifTool-13.68.tar.gz/download`                                                 | `5924f8d1c12f1ac2327eaa0fc59516506d3ae14fdaf5e691b025a0946c2453ef` |
| pillow-heif (libheif + x265 encoder, with Pillow and Little CMS)            | 1.9.0 with pillow 13.0.0                          | `pip install --target <dir> pillow-heif`                                                                                               | wheel as pip fetched it                                            |

Set `G` to the BtbN `bin` folder, `ET="perl Image-ExifTool-13.68/exiftool"`.

## Commands

```sh
# video-hevc-rotated.mov: encode, then set the rotation on a stream copy
# (-metadata:s:v rotate=90 no longer works in ffmpeg 7+)
$G/ffmpeg -f lavfi -i testsrc2=size=320x180:rate=15 -f lavfi -i sine=frequency=440 -t 2 \
  -c:v libx265 -b:v 60k -x265-params log-level=error -tag:v hvc1 -c:a aac -b:a 24k -ac 1 \
  -metadata "com.apple.quicktime.location.ISO6709=+52.2297+021.0122+100.000/" \
  -metadata creation_time=2026-12-01T10:00:00Z \
  -metadata "com.apple.quicktime.make=Apple" -metadata "com.apple.quicktime.model=iPhone 15" \
  -movflags use_metadata_tags raw.mov
$G/ffmpeg -display_rotation:v:0 90 -i raw.mov -map 0 -c copy -map_metadata 0 \
  -movflags use_metadata_tags video-hevc-rotated.mov

# video-h264-loci.mp4: ffmpeg writes location as `loci` but drops make/model, so ExifTool adds them
$G/ffmpeg -f lavfi -i testsrc2=size=320x180:rate=15 -f lavfi -i sine=frequency=440 -t 2 \
  -c:v libx264 -b:v 60k -c:a aac -b:a 24k -ac 1 -metadata location=+52.2297+021.0122/ \
  -metadata creation_time=2026-12-01T10:00:00Z -metadata make=samsung -metadata model=SM-S921B raw.mp4
$ET -o video-h264-loci.mp4 -UserData:Make=samsung -UserData:Model=SM-S921B raw.mp4

# video-vp9-location.webm
$G/ffmpeg -f lavfi -i testsrc2=size=320x180:rate=15 -f lavfi -i sine=frequency=440 -t 2 \
  -c:v libvpx-vp9 -b:v 60k -c:a libopus -b:a 24k -ac 1 -metadata location=+52.2297+021.0122/ \
  -metadata creation_time=2026-12-01T10:00:00Z video-vp9-location.webm

# photo-orientation6-gps-icc.jpg (srgb.icc comes from step 1 of the HEIC below)
$G/ffmpeg -f lavfi -i testsrc2=size=320x240 -frames:v 1 src.png
$G/ffmpeg -i src.png -q:v 5 base.jpg
$ET -o photo-orientation6-gps-icc.jpg -Orientation#=6 -GPSLatitude=52.2297 -GPSLatitudeRef=N \
  -GPSLongitude=21.0122 -GPSLongitudeRef=E -Make=Apple -Model="iPhone 15" \
  -DateTimeOriginal="2026:12:01 10:00:00" "-ICC_Profile<=srgb.icc" base.jpg
```

`photo-gps-icc.heic` took three steps, because neither pillow-heif nor
ExifTool 13.68 can write an `irot` property:

1. Encode with pillow-heif and an sRGB profile made by Pillow's `ImageCms`
   (`python3 -I mk.py <pyheif dir> <work dir>`, with `src.png` from above in the work dir):

```python
import sys
sys.path.insert(0, sys.argv[1])
from PIL import Image, ImageCms
import pillow_heif
out = sys.argv[2]
icc = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
open(out + "/srgb.icc", "wb").write(icc)
im = Image.open(out + "/src.png").convert("RGB")
pillow_heif.register_heif_opener()
im.save(out + "/base.heic", quality=40, icc_profile=icc)
```

2. Add an `irot` box (1 = 90 degrees anticlockwise) by editing the boxes
   (`python3 -I irot.py base.heic irot.heic`). It appends the 9-byte box to
   `ipco`, adds property 5 (essential) to the image's `ipma` entry, grows
   `ipco`, `iprp` and `meta`, and moves the `iloc` base offset by 10:

```python
import sys, struct
d = bytearray(open(sys.argv[1], 'rb').read())
def find(t): return d.index(t) - 4
meta, iprp, ipco, ipma, iloc = (find(t) for t in (b'meta', b'iprp', b'ipco', b'ipma', b'iloc'))
assert d[ipma+18] == 4                      # one item, 4 associations
d[ipma+18] = 5
ipma_end = ipma + struct.unpack('>I', d[ipma:ipma+4])[0]
d[ipma_end:ipma_end] = bytes([0x85])        # essential, property index 5
d[ipma:ipma+4] = struct.pack('>I', struct.unpack('>I', d[ipma:ipma+4])[0] + 1)
ipco_end = ipco + struct.unpack('>I', d[ipco:ipco+4])[0]
d[ipco_end:ipco_end] = struct.pack('>I4sB', 9, b'irot', 1)
for b, n in ((ipco, 9), (iprp, 10), (meta, 10)):
    d[b:b+4] = struct.pack('>I', struct.unpack('>I', d[b:b+4])[0] + n)
bo = iloc + 12 + 2 + 2 + 2 + 2              # iloc v0, 4/4/4 byte fields, one item
d[bo:bo+4] = struct.pack('>I', struct.unpack('>I', d[bo:bo+4])[0] + 10)
open(sys.argv[2], 'wb').write(d)
```

3. Add the Exif (ExifTool fixes the `iloc` offsets itself and keeps `irot`):

```sh
$ET -o photo-gps-icc.heic -GPSLatitude=52.2297 -GPSLatitudeRef=N -GPSLongitude=21.0122 \
  -GPSLongitudeRef=E -Make=Apple -Model="iPhone 15" -DateTimeOriginal="2026:12:01 10:00:00" irot.heic
```

## What was checked when they were made

`exiftool -a -G1 -ee` and BtbN `ffprobe`:

- MOV: `[Keys] GPS Coordinates 52 deg 13' 46.92" N, 21 deg 0' 43.92" E, 100 m`, Make `Apple`, Model `iPhone 15`, Creation Time; ffprobe `rotation=90` side data, `hvc1`, the three `com.apple.quicktime.*` format tags.
- MP4: `[UserData] Location Information ... Lat=52.22969 Lon=21.01219`, `[UserData] Make samsung`, `Model SM-S921B`, dates 2026:12:01 10:00:00; ffprobe format tags `location`, `make`, `model`, `creation_time`.
- WebM: `[Matroska] Location +52.2297+021.0122/`, `[Info] Date/Time Original 2026:12:01 10:00:00Z`; ffprobe `LOCATION`, `creation_time`.
- HEIC: `[QuickTime] Rotation Rotate 270 CW` (the `irot`), `[GPS]` position, Make, Model, `[ExifIFD] Date/Time Original`, `[ICC_Profile] sRGB built-in`; pillow-heif decodes it as 240x320 with a 588-byte ICC profile and Exif.
- JPEG: `[IFD0] Orientation Rotate 90 CW`, `[GPS]`, Make, Model, Date/Time Original, `[ICC_Profile] sRGB built-in`.
- All three videos decode to the end with ffmpeg, and a frame at 1 s exists.

## sha256

```text
f95d255d264c9fd9acfcb92c27c6af7f4410a7a224afdb8342d4bb8c328594ce  photo-gps-icc.heic
53b11c97dc063e307d3cb82b65c199b2ab0e76ce3ab6af4c8212ca19bc7f5bb4  photo-orientation6-gps-icc.jpg
1f45d5a82c187fee6ccb8127d3aa568d02a2e30c0760705d0d5439ee1cecd318  video-h264-loci.mp4
6e6f0938fc4b605258b0b5e1d941393e29d60f3107b93de121612ffcebf56da1  video-hevc-rotated.mov
61da7a15c1777b88227c2111ff5bbcff481243821da9ef2cd5e811516514956d  video-vp9-location.webm
```
