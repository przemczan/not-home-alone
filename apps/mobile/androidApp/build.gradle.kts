import com.android.build.api.artifact.SingleArtifact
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
val releaseRepository = providers.gradleProperty("nha.releaseRepository").get()
// The publisher's Google Web client ID, which phone Google account sign-in asks ID tokens for; empty turns
// it off (apps/mobile/google-sign-in/README.md).
val googleServerClientId = providers.gradleProperty("nha.googleServerClientId").getOrElse("")
// The publisher's Google Maps API key for the Play build, which the Maps SDK reads only from the manifest, so a
// family can't set one at run time; empty leaves the Play build on MapLibre (docs/location/maps.md#prototypes-for-the-build).
val googleMapsApiKey = providers.gradleProperty("nha.googleMapsApiKey").getOrElse("")

// The release key, from the environment: all four variables or none (docs/mobile-app/releasing.md). With
// none, release builds come out unsigned, and the release workflow signs them in its own job instead.
val releaseSigningVariables =
    listOf("MOBILE_KEYSTORE_FILE", "MOBILE_STORE_PASSWORD", "MOBILE_KEY_ALIAS", "MOBILE_KEY_PASSWORD")
        .associateWith { providers.environmentVariable(it).orNull?.takeIf(String::isNotEmpty) }
val releaseSigning: Map<String, String>? =
    when (releaseSigningVariables.values.count { it != null }) {
        0 -> null
        releaseSigningVariables.size -> releaseSigningVariables.mapValues { (_, value) -> value!! }
        else -> throw GradleException(
            "Set all four release signing variables or none; missing: " +
                releaseSigningVariables.filterValues { it == null }.keys.joinToString(", "),
        )
    }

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
        // Literals, as F-Droid reads them. Release writes both on the release commit it tags
        // mobile-v<version>, which never lands on main, so here they lag behind the released app
        // (docs/installation/decisions/0025-one-release-for-both-apps.md).
        versionCode = 110005
        versionName = "0.11.0-beta.5"

        manifestPlaceholders["appSignInScheme"] = appSignInScheme
        buildConfigField("String", "APP_SIGN_IN_REDIRECT_URI", "\"$appSignInRedirectUri\"")
        buildConfigField("String", "APP_DOWNLOAD_PAGE", "\"$appDownloadPage\"")
        buildConfigField("String", "RELEASE_REPOSITORY", "\"$releaseRepository\"")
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
        if (releaseSigning != null) {
            create("release") {
                storeFile = file(releaseSigning.getValue("MOBILE_KEYSTORE_FILE"))
                storePassword = releaseSigning.getValue("MOBILE_STORE_PASSWORD")
                keyAlias = releaseSigning.getValue("MOBILE_KEY_ALIAS")
                keyPassword = releaseSigning.getValue("MOBILE_KEY_PASSWORD")
            }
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
            manifestPlaceholders["googleMapsApiKey"] = googleMapsApiKey
            // Only whether there is a key: the SDK reads the key itself from the manifest.
            buildConfigField("boolean", "HAS_GOOGLE_MAPS_KEY", googleMapsApiKey.isNotEmpty().toString())
            // The symbol tables of the native libraries go into the bundle, which Play reads to make native
            // crashes legible; the F-Droid APK has no such files, so it stays as it was.
            ndk { debugSymbolLevel = "SYMBOL_TABLE" }
        }
        create("fdroid") { dimension = "store" }
    }

    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".debug"
            signingConfig = signingConfigs.getByName("debug")
        }
        getByName("release") {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
            // Nothing of the checkout's git state in the APK, so a rebuild from the tag is identical
            // (F-Droid's reproducible builds, docs/mobile-app/decisions/0011).
            vcsInfo.include = false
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

/** Fails when a merged manifest declares [permission], with [problem] as the message. */
abstract class CheckManifestPermission : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val manifests: ListProperty<RegularFile>

    @get:Input
    abstract val permission: Property<String>

    @get:Input
    abstract val problem: Property<String>

    @TaskAction
    fun check() {
        val declared = "android:name=\"${permission.get()}\""
        if (manifests.get().any { declared in it.asFile.readText() }) throw GradleException(problem.get())
    }
}

// docs/mobile-app/decisions/0026: Play forbids self-updating apps from installing packages.
val checkPlayManifest =
    tasks.register<CheckManifestPermission>("checkPlayManifest") {
        group = "verification"
        description = "Fails when the Play build's merged manifest declares REQUEST_INSTALL_PACKAGES."
        permission.set("android.permission.REQUEST_INSTALL_PACKAGES")
        problem.set("The Play build must not declare REQUEST_INSTALL_PACKAGES; keep it in the fdroid flavor's manifest")
    }
configure<ApplicationAndroidComponentsExtension> {
    onVariants(selector().withFlavor("store" to "play")) { variant ->
        checkPlayManifest.configure { manifests.add(variant.artifacts.get(SingleArtifact.MERGED_MANIFEST)) }
    }
}

dependencies {
    implementation(projects.shared)
    implementation(libs.androidx.activity.compose)
    implementation(libs.compose.runtime)
    implementation(libs.compose.ui)
    // The engine MapLibre Compose draws the family's map with: OpenGL ES, which every phone from API 26 has
    // (docs/location/maps.md#map-libraries).
    runtimeOnly(libs.maplibre.compose.runtime.opengl)
    // Phone Google account sign-in: Google's libraries, so the Play build's only (docs/mobile-app/decisions/0011).
    "playImplementation"(libs.androidx.credentials)
    "playImplementation"(libs.androidx.credentials.play.services.auth)
    "playImplementation"(libs.googleid)
    // FCM as the distributor when the member has none, through Play services with the server's VAPID key: no
    // Firebase project or SDK (docs/notifications/decisions/0008). Its manifest declares its receivers.
    "playImplementation"(libs.unifiedpush.embedded.fcm.distributor)
    // The fused location provider and activity transitions: Play services, so the Play build's only; the
    // F-Droid build takes positions through the platform's LocationManager (docs/location/decisions/0003).
    "playImplementation"(libs.play.services.location)
    // Google Maps, drawn when the admin chose it and the build has a key (docs/location/maps.md#a-hosted-map).
    "playImplementation"(libs.maps.compose)
    // The Google family map's layout (the Play build) and the debug build's location measuring screen, drawn with
    // Foundation alone (docs/location/measuring.md).
    implementation(libs.compose.foundation)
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

aboutLibraries {
    library {
        // A BOM only pins the versions of other libraries and ships no code of its own.
        exclusionPatterns.add(Regex(".*-bom").toPattern())
    }
}
