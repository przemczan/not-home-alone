plugins {
    alias(libs.plugins.kotlinMultiplatform)
    alias(libs.plugins.androidKotlinMultiplatformLibrary)
    alias(libs.plugins.composeMultiplatform)
    alias(libs.plugins.composeCompiler)
    alias(libs.plugins.kotlinSerialization)
    alias(libs.plugins.koinCompiler)
    alias(libs.plugins.ksp)
    alias(libs.plugins.androidxRoom3)
    alias(libs.plugins.kotlinter)
    alias(libs.plugins.roborazzi)
}

kotlin {
    jvmToolchain(21)

    android {
        namespace = "com.nothomealone.shared"
        compileSdk {
            version =
                release(libs.versions.android.compileSdk.get().toInt()) {
                    minorApiLevel = libs.versions.android.compileSdkMinor.get().toInt()
                }
        }
        minSdk = libs.versions.android.minSdk.get().toInt()
        androidResources { enable = true }
        withHostTest { isIncludeAndroidResources = true }
    }

    // For tests only: Compose UI and screenshot tests run on the desktop JVM, with no emulator
    // (docs/mobile-app/decisions/0010-testing.md).
    jvm()

    sourceSets {
        commonMain.dependencies {
            implementation(projects.apiClient)
            implementation(libs.compose.runtime)
            implementation(libs.compose.foundation)
            implementation(libs.compose.ui)
            implementation(libs.compose.components.resources)
            implementation(libs.compose.ui.tooling.preview)
            implementation(libs.compose.unstyled)
            implementation(libs.androidx.lifecycle.viewmodel.compose)
            // SavedStateHandle, which keeps a pending sign-in through the process dying.
            implementation(libs.androidx.lifecycle.viewmodel.savedstate)
            // LifecycleResumeEffect, for the version check on returning to the foreground.
            implementation(libs.androidx.lifecycle.runtime.compose)
            implementation(libs.androidx.navigation.compose)
            // System back for sheets and dialogs (NavigationEventHandler); navigation-compose brings it at runtime only.
            implementation(libs.androidx.navigationevent.compose)
            // initKoin and the modules are Koin types the app module calls.
            api(project.dependencies.platform(libs.koin.bom))
            api(libs.koin.core)
            implementation(libs.koin.compose)
            implementation(libs.koin.compose.viewmodel)
            implementation(libs.kotlinx.coroutines.core)
            implementation(libs.kotlinx.serialization.json)
            implementation(libs.ktor.client.core)
            implementation(libs.ktor.client.content.negotiation)
            implementation(libs.ktor.serialization.kotlinx.json)
            implementation(libs.androidx.room3.runtime)
            implementation(libs.androidx.sqlite.bundled)
            implementation(libs.androidx.datastore.preferences)
            implementation(libs.coil.compose)
            implementation(libs.coil.network.ktor3)
            // The authenticator app's QR code comes from the server as an SVG data URL (design 13.2).
            implementation(libs.coil.svg)
            // Zoom and pan in the chat image viewer, on any image; its Coil module is Android only.
            implementation(libs.telephoto.zoomable)
            // Reads the libraries the app module's AboutLibraries plugin lists, for About › Open-source licences.
            implementation(libs.aboutlibraries.core)
            // Parses note Markdown into the note editor's model; our own writer writes it back in Tiptap's form.
            implementation(libs.markdown)
        }
        androidMain.dependencies {
            implementation(libs.ktor.client.okhttp)
            implementation(libs.androidx.activity.compose)
            implementation(libs.androidx.exifinterface)
            implementation(libs.androidx.browser)
            // Passkeys in the app, in both builds: the framework's Credential Manager from Android 14, and Play
            // services' through the Play build's credentials-play-services-auth before (docs/mobile-app/decisions/0025).
            implementation(libs.androidx.credentials)
            // ProcessLifecycleOwner: the live-updates socket is open only in the foreground.
            implementation(libs.androidx.lifecycle.process)
            implementation(libs.tink.android)
            // The family's map in both builds (docs/location/maps.md#map-libraries). Android only: the JVM target
            // that runs the tests draws a plain stand-in, with no native map engine.
            implementation(libs.maplibre.compose)
            // Push in both builds (docs/notifications/decisions/0008). Its JVM Tink holds the same classes as
            // tink-android, which decrypts its pushes as well on Android.
            val connector = libs.unifiedpush.connector.get()
            implementation("${connector.module}:${connector.version}") {
                exclude(group = "com.google.crypto.tink", module = "tink")
            }
        }
        jvmMain.dependencies {
            implementation(libs.ktor.client.okhttp)
        }
        commonTest.dependencies {
            implementation(libs.kotlin.test)
            implementation(libs.kotlinx.coroutines.test)
            implementation(libs.ktor.client.mock)
            implementation(libs.turbine)
        }
        getByName("androidHostTest").dependencies {
            implementation(libs.junit)
            implementation(libs.robolectric)
            implementation(libs.androidx.test.core)
        }
        jvmTest.dependencies {
            implementation(compose.desktop.currentOs)
            implementation(libs.compose.ui.test)
            implementation(libs.kotlinx.coroutines.swing)
            implementation(libs.koin.test)
            implementation(libs.roborazzi.compose.desktop)
            // The embedded server the live-updates socket's tests connect to.
            implementation(libs.ktor.server.cio)
            implementation(libs.ktor.server.websockets)
        }
    }
}

compose.resources {
    publicResClass = true
    packageOfResClass = "com.nothomealone.resources"
}

room3 {
    schemaDirectory("$projectDir/schemas")
}

// The groups docs/mobile-app/decisions/0002 keeps off every classpath. Compose Desktop's test runtime
// (compose.desktop.currentOs) brings Material along; nothing of ours uses it.
val materialGroups =
    listOf(
        "org.jetbrains.compose.material",
        "org.jetbrains.compose.material3",
        "androidx.compose.material",
        "androidx.compose.material3",
        "com.google.android.material",
    )
configurations.configureEach {
    materialGroups.forEach { exclude(group = it) }
}

dependencies {
    add("kspAndroid", libs.androidx.room3.compiler)
    add("kspJvm", libs.androidx.room3.compiler)
}

roborazzi {
    outputDir.set(layout.projectDirectory.dir("screenshots"))
}

// ktlint checks the hand-written sources only, not what Compose resources, KSP and AGP generate into build/.
tasks.withType<org.jmailen.gradle.kotlinter.tasks.ConfigurableKtLintTask>().configureEach {
    val buildDirectory = layout.buildDirectory.get().asFile
    exclude { it.file.startsWith(buildDirectory) }
}

// NotificationTypeLabelsTest reads the server's notification type declarations and the translations, and
// PushPayloadContractTest the push payload's contract, so a change to any of them runs the tests again.
tasks.named<Test>("jvmTest") {
    // Skia's native memory grows with each screenshot test, past the heap, until the test JVM ends: a fresh JVM
    // every 100 classes keeps it within the run environment's memory.
    maxHeapSize = "512m"
    forkEvery = 100
    // The screenshot tests draw emoji with the font fontconfig falls back to: only the pinned fonts of
    // src/jvmTest/fonts are found, never the machine's, so every machine draws the same pixels.
    val fonts = file("src/jvmTest/fonts")
    inputs.dir(fonts).withPropertyName("fonts").withPathSensitivity(PathSensitivity.RELATIVE)
    environment("FONTCONFIG_FILE", fonts.resolve("fonts.conf").absolutePath)
    val repository = file("../../..")
    inputs
        .file(repository.resolve("packages/contracts/src/notifications/push-payload.ts"))
        .withPropertyName("pushPayloadContract")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs
        .dir(repository.resolve("apps/server/src"))
        .withPropertyName("serverSources")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs
        .dir(repository.resolve("packages/translations/locales"))
        .withPropertyName("translations")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
