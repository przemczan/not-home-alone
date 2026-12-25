#!/bin/bash
# Makes a fresh iPhone Simulator, waits until it has booted, and prints its ID. Needs a Mac with Xcode.
#
#   apps/mobile/iosApp/make-simulator.sh
set -euo pipefail

device=$(xcrun simctl create "NotHomeAlone" "${SIMULATOR_MODEL:-iPhone 17}")
if ! xcrun simctl bootstatus "$device" -b >&2; then
  xcrun simctl delete "$device"
  exit 1
fi
echo "$device"
