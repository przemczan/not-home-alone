# F-Droid recipe

`com.notnullsoft.nothomealone.yml` is the app's build recipe for F-Droid, in
the format of [fdroiddata](https://gitlab.com/fdroid/fdroiddata)'s
`metadata/` folder. It lives here so it is reviewed with the code; F-Droid
reads only its copy in fdroiddata.

It tells F-Droid to:

- build the `fdroid` flavor (`gradle: [fdroid]`) in `apps/mobile/androidApp`,
  from the tag `mobile-v<version>`;
- check its build against our signed APK on the GitHub Release (`Binaries`),
  and publish ours, with our signature, when the two match apart from the
  signature;
- accept only our release certificate (`AllowedAPKSigningKeys`, the same
  SHA-256 as `apps/mobile/signing/release-certificate.txt`; a test keeps them
  equal);
- find new versions by the tags `^mobile-v` (`UpdateCheckMode`) and add their
  builds by itself (`AutoUpdateMode: Version`).

The decisions are in
[0011](../../../docs/mobile-app/decisions/0011-play-and-fdroid-flavors.md) and
[0024](../../../docs/mobile-app/decisions/0024-app-releases.md); the release
runbook is [releasing.md](../../../docs/mobile-app/releasing.md).

## On hold

Since [installation 0025](../../../docs/installation/decisions/0025-one-release-for-both-apps.md),
the app ships on one GitHub Release with the server, tagged
`web-<w>_mobile-<m>`. The `mobile-v<version>` tag is still made, on the
release commit F-Droid builds from, but no GitHub Release has that tag. So
the `Binaries` URL, `releases/download/mobile-v%v/nothomealone-%v.apk`, finds
nothing, and F-Droid can't compare its build with our APK.

The recipe is left as it is. F-Droid releases are out of scope until the user
decides whether F-Droid signs the app with its own key, which drops
`Binaries` ([releasing.md](../../../docs/mobile-app/releasing.md#f-droid)).
Don't submit it until then.

## Submitting it

Done once by the user, after the first app release is published and the
real certificate fingerprint is committed.

1. Fork [fdroiddata](https://gitlab.com/fdroid/fdroiddata) on GitLab and
   clone your fork.
2. Copy the recipe to `metadata/com.notnullsoft.nothomealone.yml`.
3. Replace `OWNER` with the repository's GitHub owner, in `SourceCode`,
   `IssueTracker`, `Changelog`, `Repo` and `Binaries`. If the first release
   isn't `0.1.0`, change the build entry's `versionName`, `versionCode` and
   `commit`, and `CurrentVersion` and `CurrentVersionCode`, to match it.
4. Try it, with [fdroidserver](https://f-droid.org/docs/Installing_the_Server_and_Repo_Tools/)
   and the Android SDK installed, from the fork's root:

   ```sh
   fdroid readmeta
   fdroid lint com.notnullsoft.nothomealone
   fdroid build -v -l com.notnullsoft.nothomealone
   ```

   `readmeta` and `lint` check the recipe; `build` builds the latest version
   from source, as F-Droid's build server will.

5. Commit on a branch and open a merge request against fdroiddata, using its
   template for a new app. Say that the app has reproducible builds and that
   F-Droid should publish our signed APK, pinned by `AllowedAPKSigningKeys`.
6. Answer the reviewers there. A change they ask for goes into this copy too,
   so the two stay the same.

## Later versions

Once the recipe is in fdroiddata, nothing to do (but see [On hold](#on-hold)).
Each release that bumps the app tags `mobile-v<version>`; F-Droid's update check
finds the tag, reads `versionName` and `versionCode` from
`build.gradle.kts`, adds a build for it, builds it and publishes our APK once
it matches. It can take some days. A beta's tag, `mobile-beta-v<version>`,
doesn't start with `mobile-v`, so F-Droid never takes one.

## Build environment

The build needs JDK 21 (`jvmToolchain(21)` and
`apps/mobile/gradle/gradle-daemon-jvm.properties`). Without one on the build
server, the foojay plugin in `settings.gradle.kts` downloads a JDK, which
F-Droid doesn't accept. If F-Droid's build server lacks JDK 21, add a `sudo:`
step to the build entry that installs its `openjdk-21-jdk-headless`. Our
workflow builds with Temurin 21; if F-Droid's build then differs from ours,
diffoscope on the two APKs says whether the JDK is the cause.

## When the builds don't match

The Release workflow builds the F-Droid APK twice and stops before signing
unless both are identical, so a release that isn't reproducible never reaches
F-Droid. If that check fails, or F-Droid's own build doesn't match ours, the
release stops and F-Droid gets nothing until the cause is fixed
([releasing.md](../../../docs/mobile-app/releasing.md#when-the-reproducibility-check-fails)).

We don't fall back on our own: no F-Droid signing with its own key, and no
F-Droid repository of our own. Either would put a second certificate on
members' phones, and only the user decides that, in a new ADR.
