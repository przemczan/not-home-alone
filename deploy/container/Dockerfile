# The NotHomeAlone image (docs/installation/decisions/0018-container-image-on-ghcr.md), built
# from the release tarballs, so the image and the tarballs carry the same bits: no compile step.
# scripts/release/container.ts builds it, with the release folder as the `release` build context:
#
#   docker buildx build deploy/container --build-context release=dist/release \
#     --build-arg VERSION=X.Y.Z --platform linux/amd64,linux/arm64
#
# Both stages use the same base image, pinned by its index digest.

# Unpacks the tarball of the target's architecture on the build machine, with no emulation.
FROM --platform=$BUILDPLATFORM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS unpack
ARG VERSION
ARG TARGETARCH
COPY --from=release nothomealone-${VERSION}-linux-*.tar.gz /release/
RUN set -eu; \
    test -n "$VERSION" || { echo "Give --build-arg VERSION=X.Y.Z" >&2; exit 1; }; \
    case "$TARGETARCH" in \
      amd64) arch=x64 ;; \
      arm64) arch=arm64 ;; \
      *) echo "No release is built for $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    mkdir -p /out/opt/nothomealone; \
    tar --extract --gzip --file "/release/nothomealone-$VERSION-linux-$arch.tar.gz" \
      --strip-components=1 --directory /out/opt/nothomealone; \
    test "$(cat /out/opt/nothomealone/VERSION)" = "$VERSION" \
      || { echo "The tarball's VERSION is not $VERSION" >&2; exit 1; }; \
    test "$(cat /out/opt/nothomealone/ARCH)" = "$arch" \
      || { echo "The tarball's ARCH is not $arch" >&2; exit 1; }

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
ARG VERSION
ARG REVISION=unknown
# The repository's address, such as https://github.com/<owner>/<name>: the source label links the
# GHCR package to it.
ARG SOURCE=""
LABEL org.opencontainers.image.title="NotHomeAlone" \
      org.opencontainers.image.description="NotHomeAlone family organiser" \
      org.opencontainers.image.source="$SOURCE" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.revision="$REVISION" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

# The service user, as the script install's sysusers file makes it, with a fixed uid so a
# bind-mounted backup target can be given to it (chown 10001).
RUN set -eu; \
    groupadd --system --gid 10001 nothomealone; \
    useradd --system --uid 10001 --gid 10001 --no-create-home --home-dir /nonexistent \
      --shell /usr/sbin/nologin nothomealone; \
    install -d -m 0700 -o 10001 -g 10001 /var/lib/nothomealone

# The tarball's ffmpeg/ comes along: the server finds /opt/nothomealone/ffmpeg/bin beside its Node
# with no FFMPEG_DIR (docs/installation/decisions/0023-bundled-ffmpeg.md).
COPY --from=unpack --chown=0:0 /out/opt/nothomealone /opt/nothomealone
COPY --chown=0:0 --chmod=0755 docker-entrypoint nothomealone /usr/local/bin/

# The script install's unit sets the same; Compose's environment and .env override them. The
# server reads the secret key from $CREDENTIALS_DIRECTORY/secret.key, where Compose mounts the
# secret, and falls back to <DATA_DIR>/secret.key without it.
ENV NODE_ENV=production \
    DATA_DIR=/var/lib/nothomealone \
    LISTEN_HOST=127.0.0.1 \
    LISTEN_PORT=8470 \
    INSTALL_METHOD=container \
    CREDENTIALS_DIRECTORY=/run/secrets

WORKDIR /opt/nothomealone/server
VOLUME /var/lib/nothomealone
USER 10001:10001

# Asks the server's own health endpoint with the bundled Node, as the image has no curl.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["/opt/nothomealone/node/bin/node", "-e", "const h=process.env.LISTEN_HOST;const host=!h||h==='0.0.0.0'||h==='::'?'127.0.0.1':h.includes(':')?'['+h+']':h;fetch('http://'+host+':'+(process.env.LISTEN_PORT||'8470')+'/api/v1/health',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.status===200?0:1),()=>process.exit(1))"]

ENTRYPOINT ["docker-entrypoint"]
