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

# Node 24 to match .nvmrc; the full Debian image has the toolchain better-sqlite3 needs if no prebuilt binary fits.
FROM node:24-bookworm

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    FFMPEG_DIR=/opt/ffmpeg/bin

# pnpm comes from Corepack at the version package.json's packageManager pins.
RUN corepack enable && corepack prepare pnpm@12.22.0 --activate

# Chromium and its system libraries for test:e2e; keep the version in step with @playwright/test in package.json.
RUN npx --yes playwright@1.65.1 install --with-deps chromium \
    && chmod -R a+rx /ms-playwright

COPY --from=ffmpeg /opt/ffmpeg/bin/ffmpeg /opt/ffmpeg/bin/ffprobe /opt/ffmpeg/bin/
