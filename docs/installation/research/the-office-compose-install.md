# the-office's Docker Compose install, against not-unreachable's script

How the-office installs with Docker Compose, set beside not-unreachable's install
script for contrast. Facts only, read on 2026-12-12; the choices are for
"Grilling: installation and the helper service".

## How to read this

- Every source path is in the-office's repository (`main`, commit `29cb520934`).
- not-unreachable's script is in [not-unreachable-install.md](not-unreachable-install.md),
  its helpers in [not-unreachable-helpers.md](not-unreachable-helpers.md).

## The Compose install

- **Start:** fetch `docker-compose.yml` and `.env` from a release, fill in `.env`,
  `chmod 600 .env`, `docker compose up -d`; the setup token is in
  `docker compose logs office` (`docs/installing.md`, "Install with Docker Compose").
- **Services:** the app image (`ghcr.io/przemczan/the-office:<version>`), Postgres
  pinned by digest, and a one-shot root `data-folder` service that creates and
  chowns the data folder; Docker restarts them, there is no systemd
  (`deploy/compose/docker-compose.yml`).
- **Architectures:** images for `linux/amd64` and `linux/arm64`, glibc only
  (`docs/releasing.md`).
- **Config:** `.env` beside the compose file, passed to the container variable by
  variable so compose-only values such as `POSTGRES_PASSWORD` don't reach Project
  commands (`docker-compose.yml`,
  `services.office.environment`; `.env.example`).
- **Data:** a named volume for Postgres and a host bind mount for the data folder
  (`docker-compose.yml`, `volumes`).
- **Proxy and TLS:** none included; the app listens on `127.0.0.1:4310` and the
  admin puts a TLS proxy in front (`.env.example`; `docs/running-the-office.md`,
  "Behind a reverse proxy").
- **Upgrade:** from Settings, the app pulls the new image, sets `OFFICE_VERSION`
  in `.env`, recreates the container and rolls back if it isn't healthy; by hand,
  `docker compose pull` and `up -d`. A rollback restores code, never the database
  (`docs/installing.md`, "Updating").
- **Backup:** by hand: stop the app, `pg_dump`, tar the data folder, copy `.env`
  (`docs/installing.md`, "Backups").
- **Privilege:** the app container runs as uid 10001 but mounts the Docker socket,
  which is root-equivalent; it has no privileged helper of its own
  (`docker-compose.yml`; `README.md`).
- the-office also has a direct install for Debian and Ubuntu, with a system user,
  releases under `/opt` and a systemd unit, like not-unreachable's
  (`docs/installing.md`, "What it creates").

## Against not-unreachable's script

- Compose swaps the per-distribution checks, package installs and systemd
  hardening for one prerequisite: Docker.
- It updates from Settings without a root helper on the host, as the Docker
  socket already gives the app that power.
- Its backup covers the data folder, where uploaded files live, not only the
  database; not-unreachable's covers the database only.
- Neither install includes a reverse proxy or TLS.
- the-office's direct install checks a release signature only once a release key
  is pinned, and none is yet (`docs/installing.md`:57); not-unreachable's
  one-liner refuses an unsigned release.
