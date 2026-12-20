plugins {
    // Loaded once here, so the modules share one classloader for each plugin.
    alias(libs.plugins.aboutLibrariesAndroid) apply false
    alias(libs.plugins.androidApplication) apply false
    alias(libs.plugins.androidKotlinMultiplatformLibrary) apply false
    alias(libs.plugins.androidxRoom3) apply false
    alias(libs.plugins.composeCompiler) apply false
    alias(libs.plugins.composeMultiplatform) apply false
    alias(libs.plugins.koinCompiler) apply false
    alias(libs.plugins.kotlinMultiplatform) apply false
    alias(libs.plugins.kotlinSerialization) apply false
    alias(libs.plugins.kotlinter) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.openapiGenerator) apply false
    alias(libs.plugins.roborazzi) apply false
}

// What `pnpm mobile:check` runs (docs/mobile-app/decisions/0010-testing.md).
tasks.register("mobileCheck") {
    group = "verification"
    description = "Runs ktlint, every test, the API client's stale check and the classpath checks."
    dependsOn(
        ":shared:lintKotlin",
        ":shared:allTests",
        ":shared:verifyRoborazziJvm",
        ":api-client:checkApiClient",
        ":androidApp:lintKotlin",
        ":androidApp:checkFdroidClasspath",
        ":androidApp:checkNoMaterial",
        ":androidApp:checkPlayManifest",
    )
}

// What `pnpm mobile:screenshots` runs: records the reference images the screenshot tests compare against.
tasks.register("recordScreenshots") {
    group = "verification"
    description = "Records the Roborazzi reference images in shared/screenshots."
    dependsOn(":shared:recordRoborazziJvm")
}
