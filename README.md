# NotHomeAlone

A self-hosted family hub: a shopping list, a calendar, chat, tasks with points
and rewards, and notes, for one family on its own server. Everyone in the
family gets an account, as a Parent or a Child, and every change reaches every
open screen at once. It runs in the browser, installs as an app from it, and
has an Android app.

It is for a family that wants to keep its plans, lists and talk at home rather
than with a cloud service. It runs as one service behind an HTTPS proxy (Caddy
or Tailscale), on Raspberry Pi OS, Debian, Ubuntu, Fedora or RHEL, on x86-64 or
arm64, or in Docker Compose.

![The Today page: what to buy, today's events, unread messages and your tasks](docs/screenshots/web/today.png)

## Features

- **Today:** one page with what needs you now, from every module.
- **Shopping list:** shared lists grouped by category, a shopping mode in the
  web app, and offline changes sent once you are back online.
- **Calendar:** month, week, day and list views, birthdays, reminders, and a
  feed for the calendar app on your phone.
- **Chat:** a room for the whole family, other rooms and direct messages, with
  photos, files, replies and mentions.
- **Tasks and rewards:** chores given to someone, with steps, due dates and
  repeats; a Child earns points a Parent approves and spends them on rewards.
- **Notes:** shared notes and checklists, with their history.
- **Notifications:** in the app, by web push or UnifiedPush, and by email, with
  quiet hours.
- **Your own server:** sign in with a password, a passkey or your own SSO;
  backups and updates from Settings. No ads, no tracking, no telemetry.

<p>
  <img src="docs/screenshots/web/shopping-list.png" alt="A shopping list, its items grouped by category" width="49%">
  <img src="apps/mobile/fastlane/metadata/android/en-US/images/phoneScreenshots/5.png" alt="General, the family's room, in the Android app" width="23%">
</p>

## Buy me a coffee

If NotHomeAlone is useful to you, you can support its development.

<a href="https://buymeacoffee.com/przemczan"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy me a coffee" height="48"></a>

## Install

Decide first how the family reaches the server from outside the home (a domain
with Caddy, or Tailscale), as [the guides](docs/guides/README.md) explain. Then,
on the server:

```sh
curl -fsSL https://github.com/przemczan/not-home-alone/releases/latest/download/install.sh | sudo bash
```

It downloads the newest release, checks its signature and checksum, asks for
the public address and the default language, and installs it. It then prints
the link that sets up the first admin.
[Install with the script](docs/guides/install-with-the-script.md) has the rest,
and [Install with Docker Compose](docs/guides/install-with-compose.md) the other
way. The guides also cover [backups and restore](docs/guides/backups-and-restore.md)
and [letting a locked-out admin back in](docs/guides/regain-access.md).

The Android app is for a family whose server is set up: it asks for the
server's address, then you sign in. There is an iPhone app too. It isn't
released: you [build and install it from a Mac](docs/mobile-app/iphone-and-ipad.md).

## Docs

- [docs/guides/](docs/guides/README.md): installing, updating, backups,
  reaching the server from outside the home, and connecting Claude, Home
  Assistant and other services.
- [docs/](docs/README.md): the spec and design of every module and part, with
  their decisions.
- [deploy/](deploy/README.md): the installer, the service and the container.
- [apps/mobile/](apps/mobile/README.md): the Android app and the iPhone app.

## Develop

You need Node 24, 24.11 or newer (`.nvmrc`), and pnpm through Corepack
(`corepack enable`), or the dev container in `.devcontainer/`. The Android app
also needs JDK 21 and the Android SDK ([apps/mobile](apps/mobile/README.md)).

```sh
pnpm install            # dependencies
pnpm build              # every package and app
pnpm lint               # oxlint, then the brand check
pnpm typecheck          # TypeScript
pnpm format:check       # Prettier (pnpm format fixes it)
pnpm test               # unit and integration tests (Vitest)
pnpm exec playwright install --with-deps chromium
pnpm test:e2e           # end-to-end tests (Playwright), after pnpm build
pnpm checks             # all of these and the mobile check, as far as your branch's changes need them
```

The code is a pnpm workspace: `apps/server` (Fastify), `apps/web` (React),
`apps/mobile` (Kotlin Multiplatform), `packages/` (the API's contracts, the
design system, the translations) and `deploy/`.

### Database migrations

How to add a migration, and how to fix drizzle-kit's snapshots after merging
main into a branch with migrations of its own, is in
[docs/architecture/migrations.md](docs/architecture/migrations.md).

### Screenshots

After a change to the UI, refresh the screenshots and commit them:

```sh
pnpm screenshots
```

It runs, in order:

- `pnpm mobile:screenshots`: the Android app's screenshot tests record their
  reference images in `apps/mobile/shared/screenshots/`.
- `pnpm screenshots:store`: the store screenshots in
  `apps/mobile/fastlane/metadata/android/en-US/images/phoneScreenshots/`, drawn
  from the app's screens at full resolution
  ([Store listing](apps/mobile/fastlane/README.md#where-the-images-come-from)).
- `pnpm build`, then `pnpm screenshots:web`: a fresh server filled with a demo
  family, whose web pages are saved in `docs/screenshots/web/`
  (`scripts/screenshots/web.spec.ts`). It uses the end-to-end tests' port, so
  not while they run.

## License

NotHomeAlone is free software under the
[GNU Affero General Public License, version 3](LICENSE), made by NotNullSoft
Przemysław Telążka. See its [privacy policy](https://notnullsoft.pl/nothomealone/privacy-policy/)
and [terms of use](https://notnullsoft.pl/nothomealone/terms-of-service/).
