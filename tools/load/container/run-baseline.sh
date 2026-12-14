#!/usr/bin/env bash
# Measures the memory baseline for one architecture: builds the release tarball if
# it isn't there, builds the Debian trixie image with it installed, runs it under
# systemd capped at 2 GB, records the environment, and runs tools/load's baseline
# against it from the host. Everything lands in tools/load/out/<arch>-<time>/.
# See tools/load/README.md for the one-off setup it needs.
#
#   tools/load/container/run-baseline.sh x64|arm64 [baseline.ts options…]
#   tools/load/container/run-baseline.sh x64 --steps media   # the media step alone
set -euo pipefail

usage() {
  echo "Usage: $0 x64|arm64 [--time-scale X] [--family-action-interval S] [--stress-action-interval S]" >&2
  echo "       [--steps A,B] [--no-media-download] [--media-timeout S]" >&2
  exit 2
}

[ $# -ge 1 ] || usage
arch=$1
shift
case "$arch" in
  x64) platform=linux/amd64 ;;
  arm64) platform=linux/arm64 ;;
  *) usage ;;
esac

here=$(cd "$(dirname "$0")" && pwd)
repository=$(cd "$here/../../.." && pwd)
version=$(node -p "require('$repository/package.json').version")
release=nothomealone-$version-linux-$arch
tarball=$repository/dist/release/$release.tar.gz
image=localhost/nothomealone-baseline:$arch
container=nothomealone-baseline-$arch
host_port=18080
base_url=http://127.0.0.1:$host_port
run=$arch-$(date -u +%Y%m%dT%H%M%SZ)
out=$repository/tools/load/out/$run
mkdir -p "$out"

echo "== Release $release"
if [ ! -f "$tarball" ]; then
  (cd "$repository" && node scripts/release/build-tarball.ts --arch "$arch")
fi

echo "== Building $image"
context=$out/context
mkdir -p "$context"
# The context holds a copy of the tarball; don't leave it behind when the build fails.
trap 'rm -rf "$context"' EXIT
cp -R "$here/Containerfile" "$here/install.sh" "$here/nothomealone.service.d" "$tarball" "$context/"
podman pull --platform "$platform" docker.io/library/debian:trixie
podman build --platform "$platform" --build-arg ARCH="$arch" --build-arg VERSION="$version" \
  --tag "$image" --file "$context/Containerfile" "$context"
rm -rf "$context"

echo "== Starting $container capped at 2 GB"
# Both architectures publish the same port, so a container left by either run is in the way.
podman rm --force --ignore nothomealone-baseline-x64 nothomealone-baseline-arm64 >/dev/null
podman run --detach --name "$container" --platform "$platform" --systemd=always \
  --memory=2g --memory-swap=2g --publish "127.0.0.1:$host_port:8470" "$image" >/dev/null

stop() {
  podman exec "$container" journalctl --no-pager --unit nothomealone >"$out/journal.log" 2>&1 || true
  podman exec "$container" systemctl cat nothomealone >"$out/unit.txt" 2>&1 || true
  podman rm --force --ignore "$container" >/dev/null || true
}
trap stop EXIT

# Under emulation the first start can take minutes.
for _ in $(seq 1 300); do
  if curl --fail --silent --output /dev/null "$base_url/api/v1/health"; then break; fi
  sleep 1
done
curl --fail --silent --show-error --output /dev/null "$base_url/api/v1/health"

setup_link=$(podman exec "$container" systemd-run --pipe --wait --quiet \
  --uid=nothomealone --gid=nothomealone --property=UMask=0077 \
  --working-directory=/opt/nothomealone/current/server \
  --property=EnvironmentFile=/etc/nothomealone/config.env --setenv=DATA_DIR=/var/lib/nothomealone \
  /opt/nothomealone/current/node/bin/node dist/cli.js setup-link)

echo "== Recording the environment"
qemu=none
if [ "$arch" = arm64 ]; then
  # In an LXC the emulator is the Proxmox host's, so binfmt_misc is all there is to see of it.
  qemu=$( (qemu-aarch64-static --version 2>/dev/null || qemu-aarch64 --version 2>/dev/null ||
    sed -n 's/^\(interpreter\|flags\):* *//p' /proc/sys/fs/binfmt_misc/qemu-aarch64 2>/dev/null | paste -sd ' ' ||
    echo unknown) | head -n 1)
fi
node -e 'process.stdout.write(JSON.stringify(Object.fromEntries(process.argv.slice(1).map((pair) => { const i = pair.indexOf("="); return [pair.slice(0, i), pair.slice(i + 1)]; })), null, 2) + "\n")' \
  "run=$run" \
  "architecture=$arch" \
  "platform=$platform" \
  "hostCpu=$(lscpu | sed -n 's/^Model name:[[:space:]]*//p' | head -n 1)" \
  "hostCpus=$(nproc)" \
  "hostMemory=$(free -h | awk '/^Mem:/ {print $2}')" \
  "hostKernel=$(uname -r)" \
  "hostVirtualisation=$(systemd-detect-virt 2>/dev/null || echo none)" \
  "podman=$(podman --version)" \
  "qemu=$qemu" \
  "baseImage=docker.io/library/debian:trixie" \
  "baseImageDigest=$(podman image inspect --format '{{.Digest}}' docker.io/library/debian:trixie)" \
  "imageId=$(podman image inspect --format '{{.Id}}' "$image")" \
  "containerArchitecture=$(podman exec "$container" uname -m)" \
  "containerOs=$(podman exec "$container" sh -c '. /etc/os-release && echo "$PRETTY_NAME"')" \
  "containerSystemd=$(podman exec "$container" systemctl --version | head -n 1)" \
  "memoryCap=$(podman inspect --format '{{.HostConfig.Memory}}' "$container")" \
  "memorySwapCap=$(podman inspect --format '{{.HostConfig.MemorySwap}}' "$container")" \
  "release=$release" \
  "releaseVersion=$(podman exec "$container" cat /opt/nothomealone/current/VERSION)" \
  "releaseArchitecture=$(podman exec "$container" cat /opt/nothomealone/current/ARCH)" \
  "commit=$(git -C "$repository" rev-parse HEAD)$(git -C "$repository" diff --quiet HEAD -- . ':!tools/load' || echo '-dirty')" \
  "serverNode=$(podman exec "$container" /opt/nothomealone/current/node/bin/node --version)" \
  "loadNode=$(node --version)" \
  >"$out/environment.json"
cat "$out/environment.json"

echo "== Running the baseline (about 1 h for every step, longer under emulation)"
node --conditions=@nothomealone/source "$repository/tools/load/src/baseline.ts" --container "$container" --base-url "$base_url" \
  --setup-link "$setup_link" --out "$out" "$@" | tee "$out/figures.txt"

echo "== Done: $out"
