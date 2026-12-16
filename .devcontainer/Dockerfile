# The minimal ffmpeg chat uses for video and HEIC (docs/chat/decisions/0008-video-stripped-and-posters-with-ffmpeg.md),
# built by the release's own script so the tests run the same build a release ships. The build
# context is this folder alone, so ffmpeg/ holds a copy of scripts/release/ffmpeg/build-ffmpeg.sh and
# of its pins; scripts/release/ffmpeg/devcontainer-copy.test.ts fails when the copy drifts.
FROM node:24-bookworm AS ffmpeg

RUN apt-get update \
    && apt-get install --yes --no-install-recommends nasm \
    && rm -rf /var/lib/apt/lists/*

COPY ffmpeg/build-ffmpeg.sh ffmpeg/pins.env /build/
RUN set -a && . /build/pins.env && set +a && bash /build/build-ffmpeg.sh /opt/ffmpeg

# JDK 21 for apps/mobile (docs/mobile-app/decisions/0001), copied from Temurin's own image.
FROM eclipse-temurin:21-jdk-noble AS jdk

# Node 24 to match .nvmrc; the full Debian image has the toolchain better-sqlite3 needs if no prebuilt binary fits.
FROM node:24-bookworm

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    FFMPEG_DIR=/opt/ffmpeg/bin \
    JAVA_HOME=/opt/java/openjdk \
    ANDROID_HOME=/opt/android-sdk \
    ANDROID_SDK_ROOT=/opt/android-sdk

# pnpm comes from Corepack at the version package.json's packageManager pins.
RUN corepack enable && corepack prepare pnpm@12.22.0 --activate

# Chromium and its system libraries for test:e2e; keep the version in step with @playwright/test in package.json.
RUN npx --yes playwright@1.65.1 install --with-deps chromium \
    && chmod -R a+rx /ms-playwright

COPY --from=ffmpeg /opt/ffmpeg/bin/ffmpeg /opt/ffmpeg/bin/ffprobe /opt/ffmpeg/bin/

COPY --from=jdk /opt/java/openjdk /opt/java/openjdk

# Android SDK for apps/mobile: targetSdk 37 (decision 0008) and the build tools AGP 9.5 uses for it.
# compileSdk is API 37 minor 2 ("android-37.2"), which Compose 1.13 and Coil 3.7 require (37.1 or later).
# Since API 36.1 the SDK names platforms with a minor version; older cmdline-tools don't know that
# naming. No NDK or CMake: the app has no native code.
ARG ANDROID_CMDLINE_TOOLS=17093898
ARG ANDROID_PLATFORM=37.2
ARG ANDROID_BUILD_TOOLS=37.0.0
RUN curl -fsSL -o /tmp/cmdline-tools.zip \
        "https://dl.google.com/android/repository/commandlinetools-linux-${ANDROID_CMDLINE_TOOLS}_latest.zip" \
    && mkdir -p "$ANDROID_HOME/cmdline-tools" \
    && unzip -q /tmp/cmdline-tools.zip -d "$ANDROID_HOME/cmdline-tools" \
    && mv "$ANDROID_HOME/cmdline-tools/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest" \
    && rm /tmp/cmdline-tools.zip \
    && yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses > /dev/null \
    && "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" \
        "platform-tools" \
        "platforms;android-${ANDROID_PLATFORM}" \
        "build-tools;${ANDROID_BUILD_TOOLS}" > /dev/null

ENV PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
