import com.android.build.api.variant.ApplicationAndroidComponentsExtension
import java.net.URI
import org.gradle.api.artifacts.result.ResolvedComponentResult
import org.gradle.api.artifacts.result.ResolvedDependencyResult

plugins {
    // AGP 9 compiles the module's Kotlin itself (built-in Kotlin), with no Kotlin Android plugin.
    alias(libs.plugins.androidApplication)
    alias(libs.plugins.composeCompiler)
    alias(libs.plugins.kotlinter)
    // Writes each variant's libraries and their licences to res/raw/aboutlibraries.json, which About ›
    // Open-source licences lists: the play and fdroid builds each list what they ship.
    alias(libs.plugins.aboutLibrariesAndroid)
}

kotlin {
    jvmToolchain(21)
}

// The app link's one source in the app: the manifest's intent filter and the redirect_uri sent to the
// server both come from it (docs/mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md).
val appSignInRedirectUri = providers.gradleProperty("nha.appSignInRedirectUri").get()
val appSignInScheme = URI(appSignInRedirectUri).scheme
val appDownloadPage = providers.gradleProperty("nha.appDownloadPage").get()
// The publisher's Google Web client ID, which phone Google account sign-in asks ID tokens for; empty turns
// it off (apps/mobile/google-sign-in/README.md).
val googleServerClientId = providers.gradleProperty("nha.googleServerClientId").getOrElse("")

android {
    // The code's package; the application ID is separate (docs/mobile-app/decisions/0021).
    namespace = "com.nothomealone"
    compileSdk {
        version =
            release(libs.versions.android.compileSdk.get().toInt()) {
                minorApiLevel = libs.versions.android.compileSdkMinor.get().toInt()
            }
    }
    buildToolsVersion = libs.versions.android.buildTools.get()

    defaultConfig {
        applicationId = "com.notnullsoft.nothomealone"
        minSdk = libs.versions.android.minSdk.get().toInt()
        targetSdk = libs.versions.android.targetSdk.get().toInt()
        // Literal until the Release Task gives the version (docs/mobile-app/decisions/0011).
        versionCode = 1
        versionName = "0.1.0"

        manifestPlaceholders["appSignInScheme"] = appSignInScheme
        buildConfigField("String", "APP_SIGN_IN_REDIRECT_URI", "\"$appSignInRedirectUri\"")
        buildConfigField("String", "APP_DOWNLOAD_PAGE", "\"$appDownloadPage\"")
    }

    // One debug key for everyone, so the debug build has the same fingerprint on every developer's phone,
    // which the Google Android client of phone Google account sign-in is registered with
    // (apps/mobile/google-sign-in/README.md).
    signingConfigs {
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildFeatures {
        buildConfig = true
    }

    // One application ID for both stores, so a Play and an F-Droid build update each other when the
    // signing key matches (docs/mobile-app/decisions/0011 and 0021).
    flavorDimensions += "store"
    productFlavors {
        create("play") {
            dimension = "store"
            buildConfigField("String", "GOOGLE_SERVER_CLIENT_ID", "\"$googleServerClientId\"")
        }
        create("fdroid") { dimension = "store" }
    }

    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".debug"
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

configure<ApplicationAndroidComponentsExtension> {
    // F-Droid rejects AGP's dependency-metadata block, which is encrypted with Google's key
    // (docs/mobile-app/decisions/0011).
    beforeVariants(selector().withFlavor("store" to "fdroid")) { variant ->
        variant.dependenciesInfo.includeInApk = false
        variant.dependenciesInfo.includeInBundle = false
    }
}

dependencies {
    implementation(projects.shared)
    implementation(libs.androidx.activity.compose)
    implementation(libs.compose.runtime)
    implementation(libs.compose.ui)
    // Phone Google account sign-in: Google's libraries, so the Play build's only (docs/mobile-app/decisions/0011).
    "playImplementation"(libs.androidx.credentials)
    "playImplementation"(libs.androidx.credentials.play.services.auth)
    "playImplementation"(libs.googleid)
    // FCM as the distributor when the member has none, through Play services with the server's VAPID key: no
    // Firebase project or SDK (docs/notifications/decisions/0008). Its manifest declares its receivers.
    "playImplementation"(libs.unifiedpush.embedded.fcm.distributor)
}

/** Fails when a runtime classpath holds a module of a forbidden group, with [problem] as the message. */
abstract class CheckClasspath : DefaultTask() {
    @get:Input
    abstract val runtimeClasspaths: ListProperty<ResolvedComponentResult>

    @get:Input
    abstract val forbiddenGroups: ListProperty<String>

    @get:Input
    abstract val problem: Property<String>

    @TaskAction
    fun check() {
        val groups = forbiddenGroups.get()
        val forbidden =
            runtimeClasspaths
                .get()
                .flatMap(::modulesOf)
                .filter { module -> groups.any { module.startsWith("$it:") || module.startsWith("$it.") } }
                .toSortedSet()
        if (forbidden.isNotEmpty()) {
            throw GradleException("${problem.get()}:\n" + forbidden.joinToString("\n"))
        }
    }

    private fun modulesOf(root: ResolvedComponentResult): Set<String> {
        val seen = mutableSetOf<ResolvedComponentResult>()
        val pending = ArrayDeque(listOf(root))
        while (pending.isNotEmpty()) {
            val component = pending.removeFirst()
            if (!seen.add(component)) continue
            component.dependencies
                .filterIsInstance<ResolvedDependencyResult>()
                .forEach { pending.add(it.selected) }
        }
        return seen.mapNotNull { it.moduleVersion?.let { module -> "${module.group}:${module.name}" } }.toSet()
    }
}

fun runtimeClasspathOf(configuration: String): Provider<ResolvedComponentResult> =
    configurations.named(configuration).flatMap { it.incoming.resolutionResult.rootComponent }

// docs/mobile-app/decisions/0011
tasks.register<CheckClasspath>("checkFdroidClasspath") {
    group = "verification"
    description = "Fails when the F-Droid build's runtime classpath holds a non-free Google library."
    runtimeClasspaths.add(runtimeClasspathOf("fdroidReleaseRuntimeClasspath"))
    forbiddenGroups.set(
        listOf(
            "com.google.android.gms",
            "com.google.firebase",
            "com.google.android.play",
            "com.google.mlkit",
            "com.google.android.datatransport",
            "com.google.android.ump",
            "com.google.android.libraries",
        ),
    )
    problem.set("The F-Droid build must not hold Google's non-free libraries; move them to the play flavor")
}

// docs/mobile-app/decisions/0002: every component is ours, on Compose Unstyled and Foundation.
tasks.register<CheckClasspath>("checkNoMaterial") {
    group = "verification"
    description = "Fails when a build of the app holds a Material library."
    listOf("play", "fdroid").forEach { flavor ->
        listOf("Debug", "Release").forEach { buildType ->
            runtimeClasspaths.add(runtimeClasspathOf("$flavor${buildType}RuntimeClasspath"))
        }
    }
    forbiddenGroups.set(
        listOf(
            "org.jetbrains.compose.material",
            "org.jetbrains.compose.material3",
            "androidx.compose.material",
            "androidx.compose.material3",
            "com.google.android.material",
        ),
    )
    problem.set("The app must not hold Material; build the component on Compose Unstyled or Foundation")
}

// ktlint checks the hand-written sources only, not what Compose resources, KSP and AGP generate into build/.
tasks.withType<org.jmailen.gradle.kotlinter.tasks.ConfigurableKtLintTask>().configureEach {
    val buildDirectory = layout.buildDirectory.get().asFile
    exclude { it.file.startsWith(buildDirectory) }
}
