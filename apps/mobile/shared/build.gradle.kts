import com.mikepenz.aboutlibraries.plugin.AboutLibrariesTask
import groovy.json.JsonSlurper
import java.security.MessageDigest
import java.util.Base64
import java.util.HexFormat
import org.jetbrains.kotlin.gradle.ExperimentalKotlinGradlePluginApi
import org.jetbrains.kotlin.gradle.plugin.KotlinPlatformType
import org.jetbrains.kotlin.gradle.tasks.KotlinCompilationTask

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
    // Lists the iPhone app's libraries and their licences for About › Licences; the Android builds list their own in
    // the app module.
    alias(libs.plugins.aboutLibraries)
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

    // The iPhone and its Simulator, for apps/mobile/iosApp (docs/mobile-app/decisions/0033-ios-app.md).
    listOf(iosArm64(), iosSimulatorArm64()).forEach { target ->
        target.binaries.framework {
            baseName = "Shared"
            isStatic = true
        }
    }

    // What the phones share and the JVM, which only runs the tests, has no use for: phoneMain, the family's map.
    @OptIn(ExperimentalKotlinGradlePluginApi::class)
    applyDefaultHierarchyTemplate {
        common {
            group("phone") {
                withCompilations { it.platformType == KotlinPlatformType.androidJvm }
                group("ios")
            }
        }
    }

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
            // The authenticator app's QR code comes from the server as an SVG data URL.
            implementation(libs.coil.svg)
            // Zoom and pan in the chat image viewer, on any image; its Coil module is Android only.
            implementation(libs.telephoto.zoomable)
            // Reads the libraries the AboutLibraries plugin lists, for About › Licences.
            implementation(libs.aboutlibraries.core)
            // Parses note Markdown into the note editor's model; our own writer writes it back in Tiptap's form.
            implementation(libs.markdown)
            // Draws the QR code of About › Share the app on the phone.
            implementation(libs.qrose)
        }
        getByName("phoneMain").dependencies {
            // The family's map (docs/location/maps.md#map-libraries). The JVM target that runs the tests draws a plain
            // stand-in, with no native map engine.
            implementation(libs.maplibre.compose)
        }
        androidMain.dependencies {
            implementation(libs.ktor.client.okhttp)
            implementation(libs.androidx.activity.compose)
            implementation(libs.androidx.exifinterface)
            implementation(libs.androidx.browser)
            // The app lock's prompt, in both builds (docs/mobile-app/decisions/0043).
            implementation(libs.androidx.biometric)
            // Passkeys in the app, in both builds: the framework's Credential Manager from Android 14, and Play
            // services' through the Play build's credentials-play-services-auth before (docs/mobile-app/decisions/0025).
            implementation(libs.androidx.credentials)
            // ProcessLifecycleOwner: the live-updates socket is open only in the foreground.
            implementation(libs.androidx.lifecycle.process)
            implementation(libs.tink.android)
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
        iosMain.dependencies {
            implementation(libs.ktor.client.darwin)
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
            // Reads back the QR code the app draws.
            implementation(libs.zxing.core)
        }
    }
}

/**
 * Writes the release signing keys deploy/keys/release-signing/ pins as Kotlin, the keys the in-app updater
 * verifies a release's SHA256SUMS.sig with (docs/mobile-app/decisions/0026), so the keys have one source.
 * It checks the folder as packages/update-helper/src/release/pinned-keys.ts does.
 */
@CacheableTask
abstract class GeneratePinnedReleaseSigningKeys : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val keysDirectory: DirectoryProperty

    @get:OutputDirectory
    abstract val outputDirectory: DirectoryProperty

    @TaskAction
    fun generate() {
        val folder = keysDirectory.get().asFile
        val entries = (JsonSlurper().parse(folder.resolve("keys.json")) as Map<*, *>)["keys"] as? List<*>
        if (entries.isNullOrEmpty()) throw GradleException("keys.json pins no key")
        val keys =
            entries.mapIndexed { index, entry ->
                val fields = entry as? Map<*, *> ?: throw GradleException("keys.json key ${index + 1} is not well-formed")
                val id = fields["id"] as? String
                if (id == null || !Regex("[0-9a-f]{16}").matches(id) || fields["file"] != "$id.pem") {
                    throw GradleException("keys.json key ${index + 1} is not well-formed")
                }
                if (fields["role"] !in listOf("active", "backup", "previous")) {
                    throw GradleException("keys.json key ${index + 1} has no known role")
                }
                id to rawPublicKey(id, folder.resolve("$id.pem").readText())
            }
        if (keys.map { it.first }.toSet().size != keys.size) throw GradleException("keys.json lists a key twice")
        val encoder = Base64.getEncoder()
        val source =
            buildString {
                appendLine("// Generated by :shared:generatePinnedReleaseSigningKeys from deploy/keys/release-signing/.")
                appendLine("package com.nothomealone.appupdate")
                appendLine()
                appendLine("internal val pinnedReleaseSigningKeys: List<ReleaseSigningKey> =")
                appendLine("    listOf(")
                keys.forEach { (id, key) -> appendLine("        ReleaseSigningKey(\"$id\", \"${encoder.encodeToString(key)}\"),") }
                appendLine("    )")
            }
        val target = outputDirectory.get().asFile.resolve("com/nothomealone/appupdate/PinnedReleaseSigningKeys.kt")
        target.parentFile.mkdirs()
        target.writeText(source)
    }

    /** The raw 32-byte ed25519 key of [pem], an SPKI PEM, which must be the key [id] names. */
    private fun rawPublicKey(
        id: String,
        pem: String,
    ): ByteArray {
        val der =
            Base64.getDecoder().decode(
                pem.lines().filterNot { it.startsWith("-----") }.joinToString("").trim(),
            )
        val prefix = HexFormat.of().parseHex("302a300506032b6570032100")
        if (der.size != prefix.size + 32 || !der.copyOfRange(0, prefix.size).contentEquals(prefix)) {
            throw GradleException("$id.pem is not an ed25519 public key")
        }
        val key = der.copyOfRange(prefix.size, der.size)
        val digest = MessageDigest.getInstance("SHA-256").digest(key)
        if (HexFormat.of().formatHex(digest).take(16) != id) throw GradleException("$id.pem holds another key")
        return key
    }
}

val generatePinnedReleaseSigningKeys by tasks.registering(GeneratePinnedReleaseSigningKeys::class) {
    keysDirectory.set(layout.projectDirectory.dir("../../../deploy/keys/release-signing"))
    outputDirectory.set(layout.buildDirectory.dir("generated/pinnedReleaseSigningKeys/commonMain/kotlin"))
}
kotlin.sourceSets.commonMain {
    kotlin.srcDir(generatePinnedReleaseSigningKeys.map { it.outputDirectory })
}

/**
 * Writes the gradle.properties values the iOS app needs as Kotlin, as the app module's BuildConfig holds them
 * on Android, so each has one source.
 */
@CacheableTask
abstract class GenerateIosBuildSettings : DefaultTask() {
    /** Each constant's name and value. */
    @get:Input
    abstract val settings: MapProperty<String, String>

    @get:OutputDirectory
    abstract val outputDirectory: DirectoryProperty

    @TaskAction
    fun generate() {
        val source =
            buildString {
                appendLine("// Generated by :shared:generateIosBuildSettings from apps/mobile/gradle.properties.")
                appendLine("package com.nothomealone.platform")
                appendLine()
                settings.get().toSortedMap().forEach { (name, value) -> appendLine("internal const val $name: String = \"$value\"") }
            }
        val target = outputDirectory.get().asFile.resolve("com/nothomealone/platform/IosBuildSettings.kt")
        target.parentFile.mkdirs()
        target.writeText(source)
    }
}

val generateIosBuildSettings = tasks.register<GenerateIosBuildSettings>("generateIosBuildSettings") {
    settings.put("APP_SIGN_IN_REDIRECT_URI", providers.gradleProperty("nha.appSignInRedirectUri"))
    settings.put("APP_DOWNLOAD_PAGE", providers.gradleProperty("nha.appDownloadPage"))
    settings.put("RELEASE_REPOSITORY", providers.gradleProperty("nha.releaseRepository"))
    outputDirectory.set(layout.buildDirectory.dir("generated/iosBuildSettings/iosMain/kotlin"))
}
kotlin {
    sourceSets.iosMain {
        kotlin.srcDir(generateIosBuildSettings.map { it.outputDirectory })
    }
}

aboutLibraries {
    // By default only JVM classpaths are read, and iOS has none.
    collect.all = true
    library {
        // A BOM only pins the versions of other libraries and ships no code of its own.
        exclusionPatterns.add(Regex(".*-bom").toPattern())
    }
}

/** The iPhone app's own Compose resources that the build writes: `files/aboutlibraries.json`, its libraries. */
val iosLibraryList = layout.buildDirectory.dir("generated/aboutLibraries/iosMain/composeResources")
val exportIosLibraries =
    tasks.register<AboutLibrariesTask>("exportIosLibraries") {
        // By its whole name, as the plugin's own task for the target looks for classpaths. A device's libraries: the
        // Simulator's are the same.
        variant = "iosArm64CompileKlibraries"
        configureOutputFile(iosLibraryList.map { it.file("files/aboutlibraries.json") })
        configure()
    }

compose.resources {
    publicResClass = true
    packageOfResClass = "com.nothomealone.resources"
    customDirectory(
        sourceSetName = "iosMain",
        directoryProvider = exportIosLibraries.map { iosLibraryList.get() },
    )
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
    add("kspIosArm64", libs.androidx.room3.compiler)
    add("kspIosSimulatorArm64", libs.androidx.room3.compiler)
}

roborazzi {
    outputDir.set(layout.projectDirectory.dir("screenshots"))
}

// ktlint checks the hand-written sources only, not what Compose resources, KSP and AGP generate into build/. It is
// given their folder: generated sources that are only excluded are still made first, which for iosArm64 compiles
// the whole module once more. After the project is evaluated, as kotlinter adds its tasks and their sources then.
afterEvaluate {
    tasks.withType<org.jmailen.gradle.kotlinter.tasks.ConfigurableKtLintTask>().configureEach {
        val sourceSet = name.removePrefix("lintKotlin").removePrefix("formatKotlin").replaceFirstChar(Char::lowercase)
        setSource(layout.projectDirectory.dir("src/$sourceSet/kotlin"))
    }
}

val STORE_SCREENSHOTS = "com.nothomealone.store.StoreScreenshotTest"
val NOTIFICATION_TYPE_LABELS = "com.nothomealone.settings.notifications.NotificationTypeLabelsTest"

/** Emoji are drawn with the font fontconfig falls back to: only the pinned ones of src/jvmTest/fonts, never the machine's. */
fun Test.usePinnedFonts() {
    val fonts = file("src/jvmTest/fonts")
    inputs.dir(fonts).withPropertyName("fonts").withPathSensitivity(PathSensitivity.RELATIVE)
    environment("FONTCONFIG_FILE", fonts.resolve("fonts.conf").absolutePath)
}

// PushPayloadContractTest reads the push payload's contract, so a change to it runs the tests again.
val jvmTest = tasks.named<Test>("jvmTest") {
    // Writes the store's screenshots, and only when asked to: writeStoreScreenshots.
    filter.excludeTestsMatching(STORE_SCREENSHOTS)
    // Has a task of its own, notificationTypeLabelsTest, as it alone reads the server's sources.
    filter.excludeTestsMatching(NOTIFICATION_TYPE_LABELS)
    // Skia's native memory grows with each screenshot test, past the heap, until the test JVM ends: a fresh JVM
    // every 100 classes keeps it within the run environment's memory.
    maxHeapSize = "512m"
    forkEvery = 100
    // The most that pays off within that memory (docs/architecture/research/checks-duration.md, option A).
    maxParallelForks = 3
    // Never beside the compiler, which fills Gradle's own heap: with the JVM sources already compiled, the tests would
    // start while the iOS and Android ones still compile, and together they outgrow that memory.
    mustRunAfter(tasks.withType<KotlinCompilationTask<*>>())
    usePinnedFonts()
    val repository = file("../../..")
    inputs
        .file(repository.resolve("packages/contracts/src/notifications/push-payload.ts"))
        .withPropertyName("pushPayloadContract")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs
        .file(repository.resolve("packages/contracts/src/rewards/reward-emoji.ts"))
        .withPropertyName("rewardEmojiContract")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    // The updater's signature tests read the update helper's signed release.
    inputs
        .dir(repository.resolve("packages/update-helper/src/release/fixtures/signed-release"))
        .withPropertyName("signedReleaseFixture")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}

// NotificationTypeLabelsTest reads the server's notification type declarations and the translations. Apart from jvmTest, so
// that a change to the server's sources runs this one class again and not every JVM test.
val notificationTypeLabelsTest = tasks.register<Test>("notificationTypeLabelsTest") {
    group = "verification"
    description = "Checks that every notification type the server declares has its name in the app."
    // The files themselves, not jvmTest mapped to them, which would run every test first.
    testClassesDirs = jvmTest.get().testClassesDirs
    classpath = jvmTest.get().classpath
    filter.includeTestsMatching(NOTIFICATION_TYPE_LABELS)
    // Never one more JVM beside jvmTest's, which need most of the run environment's memory.
    mustRunAfter(jvmTest)
    val repository = file("../../..")
    inputs
        .dir(repository.resolve("apps/server/src"))
        .withPropertyName("serverSources")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs
        .dir(repository.resolve("packages/translations/locales"))
        .withPropertyName("translations")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}

// allTests runs only the targets' own test tasks by itself, and mobileCheck runs the tests through it.
tasks.named("allTests") { dependsOn(notificationTypeLabelsTest) }

// What `pnpm screenshots:store` runs. It writes files the repository keeps, so it runs whenever asked, and never from the
// build cache.
tasks.register<Test>("writeStoreScreenshots") {
    group = "documentation"
    description = "Writes the store's screenshots in fastlane/metadata/android/en-US/images/phoneScreenshots."
    // The files themselves, not jvmTest mapped to them, which would run every test first.
    testClassesDirs = jvmTest.get().testClassesDirs
    classpath = jvmTest.get().classpath
    filter.includeTestsMatching(STORE_SCREENSHOTS)
    usePinnedFonts()
    outputs.upToDateWhen { false }
    outputs.cacheIf { false }
}
