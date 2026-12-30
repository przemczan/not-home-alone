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
- `pnpm screenshots:store` draws the screenshots straight from the app's screens
  and replaces the images in the folder; commit them. Each is drawn at full
  resolution, on a phone of 390 x 780 dp at three pixels to a dp, so 1170 x 2340
  without alpha: Play wants the long side to be at most twice the short side.
  `StoreScreenshotTest` in `apps/mobile/shared/src/jvmTest/` (package `store`)
  names the screens and their order. They show the screenshot tests' made-up
  family, and the family map a made-up town (`MadeUpTown`), so no real person,
  place or map data is on them.

## Changelogs

The Release workflow writes the changelog files for each new version code, on
the release commit tagged `mobile-v<version>`; they never land on `main`, so
the `changelogs/` here stop at the last one written by hand.
