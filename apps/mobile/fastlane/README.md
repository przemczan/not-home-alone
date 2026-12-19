# Store listing

`metadata/android/` is the Android app's store listing in the fastlane layout,
which F-Droid reads too. Google Play gets it from
`tools/mobile-release/src/publish-play.ts --listing`.

## Contents

- `en-US/` and `pl-PL/`: `title.txt`, `short_description.txt`,
  `full_description.txt` and `changelogs/<versionCode>.txt`.
- `en-US/images/`: `icon.png`, `featureGraphic.png` and `phoneScreenshots/`.
  The images live only in en-US; Play and F-Droid fall back to it for other
  languages.

## Limits

Counted in Unicode code points, without the final newline.

| File                    | Limit                       |
| ----------------------- | --------------------------- |
| `title.txt`             | 30 characters               |
| `short_description.txt` | 80 characters               |
| `full_description.txt`  | 4000 characters, plain text |
| `changelogs/<n>.txt`    | 500 characters              |
| `icon.png`              | 512 x 512                   |
| `featureGraphic.png`    | 1024 x 500, no alpha        |
| `phoneScreenshots/`     | 2 to 8 images               |

`tools/mobile-release/src/listing-limits.test.ts` checks all of this, and that
both languages have a changelog for the current `versionCode`.

## Where the images come from

- The icon and the feature graphic are drawn from the brand files in
  `packages/design-system/src/brand/` (`app-icon.svg`, `logo-full-light.svg`).
- The screenshots are the light Roborazzi references in
  `apps/mobile/shared/screenshots/screens/` (360 x 780). Play wants the long
  side to be at most twice the short side, and 780 / 360 is more. Each image is
  padded left and right to 390 x 780 by repeating its edge pixels, then scaled
  up three times to 1170 x 2340 with a Lanczos kernel. `pnpm screenshots:store`
  (`scripts/screenshots/store.ts`, which names the screens and their order)
  writes them; run it after `pnpm mobile:screenshots` and commit the result.

## Changelogs

The Release workflow writes the changelog files for each new version code, on
the release commit tagged `mobile-v<version>`; they never land on `main`, so
the `changelogs/` here stop at the last one written by hand.
