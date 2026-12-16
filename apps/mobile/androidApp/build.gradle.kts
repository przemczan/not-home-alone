import com.android.build.api.variant.ApplicationAndroidComponentsExtension
import org.gradle.api.artifacts.result.ResolvedComponentResult
import org.gradle.api.artifacts.result.ResolvedDependencyResult

plugins {
    // AGP 9 compiles the module's Kotlin itself (built-in Kotlin), with no Kotlin Android plugin.
    alias(libs.plugins.androidApplication)
    alias(libs.plugins.composeCompiler)
    alias(libs.plugins.kotlinter)
}

kotlin {
    jvmToolchain(21)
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
        // Literal until the Release Task gives the version (docs/mobile-app/decisions/0011).
        versionCode = 1
        versionName = "0.1.0"
    }

    buildFeatures {
        buildConfig = true
    }

    // One application ID for both stores, so a Play and an F-Droid build update each other when the
    // signing key matches (docs/mobile-app/decisions/0011 and 0021).
    flavorDimensions += "store"
    productFlavors {
        create("play") { dimension = "store" }
        create("fdroid") { dimension = "store" }
    }

    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".debug"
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
}

/**
 * Fails when the F-Droid build's runtime classpath holds a non-free Google library
 * (docs/mobile-app/decisions/0011).
 */
abstract class CheckFdroidClasspath : DefaultTask() {
    @get:Input
    abstract val runtimeClasspath: Property<ResolvedComponentResult>

    @get:Input
    abstract val forbiddenGroups: ListProperty<String>

    @TaskAction
    fun check() {
        val groups = forbiddenGroups.get()
        val forbidden =
            modulesOf(runtimeClasspath.get())
                .filter { module -> groups.any { module.startsWith("$it:") || module.startsWith("$it.") } }
                .sorted()
        if (forbidden.isNotEmpty()) {
            throw GradleException(
                "The F-Droid build must not hold Google's non-free libraries; move them to the play flavor:\n" +
                    forbidden.joinToString("\n"),
            )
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

tasks.register<CheckFdroidClasspath>("checkFdroidClasspath") {
    group = "verification"
    description = "Fails when the F-Droid build's runtime classpath holds a non-free Google library."
    runtimeClasspath.set(
        configurations.named("fdroidReleaseRuntimeClasspath").flatMap { it.incoming.resolutionResult.rootComponent },
    )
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
}

// ktlint checks the hand-written sources only, not what Compose resources, KSP and AGP generate into build/.
tasks.withType<org.jmailen.gradle.kotlinter.tasks.ConfigurableKtLintTask>().configureEach {
    val buildDirectory = layout.buildDirectory.get().asFile
    exclude { it.file.startsWith(buildDirectory) }
}
