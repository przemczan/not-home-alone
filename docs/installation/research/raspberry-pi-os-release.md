# Raspberry Pi OS: what `/etc/os-release` reports

64-bit Raspberry Pi OS reports plain Debian (`ID=debian`, no `ID_LIKE`); 32-bit
reports `ID=raspbian`, `ID_LIKE=debian`. The 32-bit image also boots a 64-bit
kernel on a Pi 4 or 5, so the preflight checks the userland's architecture as
well as `uname -m`.

## How to read this

- Read on 2026-12-12 from the newest images on `downloads.raspberrypi.com` and
  the `base-files` packages they list. The values come from the packages
  themselves, not from a running Pi.
- `/etc/os-release` is a symlink to `../usr/lib/os-release`, shipped by
  `base-files`. pi-gen, which builds the images, only reads the file
  (`export-image/05-finalise/01-run.sh`:105) and never writes it. Raspberry Pi's
  own archive has no `base-files` for bookworm or trixie
  ([arm64 Packages](https://archive.raspberrypi.com/debian/dists/trixie/main/binary-arm64/Packages.gz)).
  So each image's `base-files` version decides its os-release.

## Current releases

Trixie (Debian 13) is the current release, announced on 2 October 2025
([Raspberry Pi news](https://www.raspberrypi.com/news/trixie-the-new-version-of-raspberry-pi-os/)).
Bookworm (Debian 12) is still published as "oldstable".

| Image | Built from | `base-files` | `ID` | `ID_LIKE` | `VERSION_ID` | `VERSION_CODENAME` |
|---|---|---|---|---|---|---|
| Trixie 64-bit (arm64) | pi-gen `arm64` | [13.8+deb13u8](http://deb.debian.org/debian/pool/main/b/base-files/base-files_13.8+deb13u8_arm64.deb) (Debian) | `debian` | none | `"13"` | `trixie` |
| Trixie 32-bit (armhf) | pi-gen `master` | [13.8+rpi1+deb13u6](http://raspbian.raspberrypi.com/raspbian/pool/main/b/base-files/base-files_13.8+rpi1+deb13u6_armhf.deb) (Raspbian) | `raspbian` | `debian` | `"13"` | `trixie` |
| Bookworm 64-bit (arm64) | pi-gen `bookworm-arm64` | [12.4+deb12u15](http://deb.debian.org/debian/pool/main/b/base-files/base-files_12.4+deb12u15_arm64.deb) (Debian) | `debian` | none | `"12"` | `bookworm` |
| Bookworm 32-bit (armhf) | pi-gen `bookworm` | [12.4+rpi1+deb12u14](http://raspbian.raspberrypi.com/raspbian/pool/main/b/base-files/base-files_12.4+rpi1+deb12u14_armhf.deb) (Raspbian) | `raspbian` | `debian` | `"12"` | `bookworm` |

`PRETTY_NAME` is `Debian GNU/Linux 13 (trixie)` on 64-bit and
`Raspbian GNU/Linux 13 (trixie)` on 32-bit; Bookworm's is the same with
`12 (bookworm)`. Trixie's files also carry `DEBIAN_VERSION_FULL`. Nothing in
either file names Raspberry Pi OS.

Sources for each row: the image's `.info` file, which lists the pi-gen commit
and every installed package with its version:

- Trixie 64-bit: [Lite](https://downloads.raspberrypi.com/raspios_lite_arm64/images/raspios_lite_arm64-2026-12-11/2026-12-11-raspios-trixie-arm64-lite.info),
  [Desktop](https://downloads.raspberrypi.com/raspios_arm64/images/raspios_arm64-2026-12-12/2026-12-12-raspios-trixie-arm64.info);
  pi-gen [`arm64`](https://github.com/RPi-Distro/pi-gen/tree/ac7da68984dee90bee0e581a3dd2af067ec824bd)
  bootstraps from [deb.debian.org](https://github.com/RPi-Distro/pi-gen/blob/ac7da68984dee90bee0e581a3dd2af067ec824bd/stage0/prerun.sh).
- Trixie 32-bit: [Lite](https://downloads.raspberrypi.com/raspios_lite_armhf/images/raspios_lite_armhf-2026-12-10/2026-12-10-raspios-trixie-armhf-lite.info),
  [Desktop](https://downloads.raspberrypi.com/raspios_armhf/images/raspios_armhf-2026-12-12/2026-12-12-raspios-trixie-armhf.info);
  pi-gen [`master`](https://github.com/RPi-Distro/pi-gen/tree/ef670ac8d460d683c25cebdfededcdf782d7ae92)
  bootstraps from [raspbian.raspberrypi.com](https://github.com/RPi-Distro/pi-gen/blob/ef670ac8d460d683c25cebdfededcdf782d7ae92/stage0/prerun.sh).
- Bookworm 64-bit: [Lite](https://downloads.raspberrypi.com/raspios_oldstable_lite_arm64/images/raspios_oldstable_lite_arm64-2026-12-10/2026-12-10-raspios-bookworm-arm64-lite.info),
  pi-gen [`bookworm-arm64`](https://github.com/RPi-Distro/pi-gen/tree/ed270be6b116314973d34ba01715c8e7a700a24e).
- Bookworm 32-bit: [Lite](https://downloads.raspberrypi.com/raspios_oldstable_lite_armhf/images/raspios_oldstable_lite_armhf-2026-12-10/2026-12-10-raspios-bookworm-armhf-lite.info),
  pi-gen [`bookworm`](https://github.com/RPi-Distro/pi-gen/tree/1a7713a682bea60401240f767748e5f9c13ff8f9).

**Lite and Desktop:** both builds of each architecture list the same
`base-files` (Lite is pi-gen's stage2, Desktop its stage4), so their
os-release files are identical. The preflight can't tell them apart and
needn't.

**Telling Raspberry Pi OS from Debian:** pi-gen writes `/etc/rpi-issue`
(`Raspberry Pi reference <date>`, then the pi-gen commit;
[`scripts/common`](https://github.com/RPi-Distro/pi-gen/blob/ac7da68984dee90bee0e581a3dd2af067ec824bd/scripts/common)).
It is the only marker. Use it to word a message, never to accept or refuse.

## A 64-bit kernel under a 32-bit userland

- Both 32-bit images install `linux-image-rpi-v8:arm64`, a 64-bit kernel,
  beside the 32-bit ones (see their `.info` files above).
- The firmware's `arm_64bit` "defaults to 1 on Raspberry Pi 4, 400, and
  Compute Module 4 and 4S", and the Pi 5 family loads a 64-bit kernel
  (`kernel_2712.img`, or else `kernel8.img`)
  ([config.txt docs](https://www.raspberrypi.com/documentation/computers/config_txt.html#arm_64bit),
  [source](https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/config_txt/boot.adoc)).
- So 32-bit Raspberry Pi OS on NotHomeAlone's target Pi
  ([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md))
  reports `uname -m` = `aarch64`. not-unreachable's architecture check
  ([install research](not-unreachable-install.md#preflight-checks)) would pass
  it. The arm64 release then fails to run, because the system has no arm64
  loader or libraries. `dpkg --print-architecture` reports the userland
  (`armhf` there, `arm64` on 64-bit).

## The preflight rule

Read `ID`, `VERSION_ID` and `PRETTY_NAME` from `/etc/os-release`, as
not-unreachable does (`check_distribution`), then:

1. **Accept by `ID` only, never by `ID_LIKE`.** 32-bit Raspberry Pi OS has
   `ID_LIKE=debian`, so a rule that accepts on `ID_LIKE` lets it through.
2. **`ID=raspbian` is refused by name**, before any architecture check:
   `Raspberry Pi OS (32-bit) is not supported: install 64-bit Raspberry Pi OS (Lite or Desktop) on a Raspberry Pi 4 or 5.`
3. **`ID=debian` with `VERSION_ID` 12 or newer is accepted.** This covers
   Debian and 64-bit Raspberry Pi OS (Bookworm and Trixie, Lite and Desktop)
   with one rule. `VERSION_ID` is enough and the codename is not checked. A
   future release passes without a script change. A system with no
   `VERSION_ID`, such as Debian testing, is refused.
4. **The architecture is the machine's and the userland's.** `uname -m` maps
   to the release architecture (`x86_64` → `x64`, `aarch64` → `arm64`) and
   must match the tarball. On apt systems, `dpkg --print-architecture` must also
   be the matching Debian name (`amd64`, `arm64`). A 64-bit kernel under a 32-bit
   userland (Debian armhf, or any other) is refused:
   `This system runs a 64-bit kernel with a 32-bit (armhf) userland: install a 64-bit system, such as 64-bit Raspberry Pi OS.`
   dnf systems keep the `uname -m` check alone, as not-unreachable does.

Every refusal exits before anything changes, as the rest of the preflight does
([install script](../install-script.md#steps)).

## Still unknown

- Not checked on a running Pi. The values come from the packages the images
  list, and an image could change `/usr/lib/os-release` after install. pi-gen
  doesn't, and Raspberry Pi's archive carries no `base-files`; other packages
  in it were not searched.
- Whether a future Raspberry Pi OS gets an `ID` of its own. The preflight would
  then refuse it as any other system, with the generic "not supported"
  message, which is safe but needs a script change. CI could guard it by running the preflight against the newest
  image's os-release.
- Raspberry Pi OS "Full" (stage5) was not read. It is built on Desktop and is
  expected to match it.
- A Pi 3 or Zero 2 W running 64-bit Raspberry Pi OS passes this rule. It sits
  below the minimum server, and RAM is not part of this rule.
