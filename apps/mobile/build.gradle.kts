import org.gradle.api.tasks.testing.logging.TestExceptionFormat

plugins {
    // Loaded once here, so the modules share one classloader for each plugin.
    alias(libs.plugins.aboutLibraries) apply false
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

// A failed test prints its message, causes and stack trace, so a CI log alone says what failed.
subprojects {
    tasks.withType<AbstractTestTask>().configureEach {
        testLogging.exceptionFormat = TestExceptionFormat.FULL
    }
}

// What `pnpm mobile:check` runs (docs/mobile-app/decisions/0010-testing.md; the iOS compile, 0033-ios-app.md).
tasks.register("mobileCheck") {
    group = "verification"
    description = "Runs ktlint, every test, the iOS compile, the API client's stale check and the classpath checks."
    dependsOn(
        ":shared:lintKotlin",
        ":shared:allTests",
        ":shared:compileTestKotlinIosSimulatorArm64",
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
