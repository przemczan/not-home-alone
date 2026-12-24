import org.openapitools.generator.gradle.plugin.tasks.GenerateTask

// The API client is generated from the committed OpenAPI file and committed itself
// (docs/mobile-app/decisions/0004-generated-api-client.md). The generated sources are never edited:
// `pnpm mobile:api` writes them again, and `checkApiClient` fails when they're stale.

plugins {
    alias(libs.plugins.kotlinMultiplatform)
    alias(libs.plugins.androidKotlinMultiplatformLibrary)
    alias(libs.plugins.kotlinSerialization)
    alias(libs.plugins.openapiGenerator)
}

kotlin {
    jvmToolchain(21)

    android {
        namespace = "com.nothomealone.api"
        compileSdk {
            version =
                release(libs.versions.android.compileSdk.get().toInt()) {
                    minorApiLevel = libs.versions.android.compileSdkMinor.get().toInt()
                }
        }
        minSdk = libs.versions.android.minSdk.get().toInt()
    }

    // The shared module's JVM target, which runs its tests, needs the client too.
    jvm()

    iosArm64()
    iosSimulatorArm64()

    sourceSets {
        commonMain.dependencies {
            api(libs.ktor.client.core)
            api(libs.kotlinx.datetime)
            implementation(libs.ktor.client.content.negotiation)
            implementation(libs.ktor.serialization.kotlinx.json)
            implementation(libs.kotlinx.serialization.json)
        }
    }
}

val repositoryRoot = rootDir.resolve("../..")
val fixedOpenApiFile = layout.buildDirectory.file("openapi/openapi.fixed.json")
val generatedClientDirectory = layout.buildDirectory.dir("generated/openapi")
val committedSourcesDirectory = layout.projectDirectory.dir("src/commonMain/kotlin")

// The generator can't read the file as it is; the script's fixes are listed in ADR 0004.
val fixOpenApi = tasks.register<Exec>("fixOpenApi") {
    description = "Writes the generator's fixed-up copy of packages/contracts/openapi.json."
    val openApiFile = repositoryRoot.resolve("packages/contracts/openapi.json")
    val script = repositoryRoot.resolve("apps/mobile/scripts/fix-openapi.ts")
    inputs.file(openApiFile)
    inputs.file(script)
    outputs.file(fixedOpenApiFile)
    executable = "node"
    args(script.path, openApiFile.path, fixedOpenApiFile.get().asFile.path)
}

tasks.named<GenerateTask>("openApiGenerate") {
    dependsOn(fixOpenApi)
    generatorName = "kotlin"
    library = "multiplatform"
    inputSpec = fixedOpenApiFile
    outputDir = generatedClientDirectory
    packageName = "com.nothomealone.api"
    configOptions =
        mapOf(
            "dateLibrary" to "kotlinx-datetime",
            "generateOneOfAnyOfWrappers" to "true",
        )
    enumNameMappings = mapOf("name" to "name_")
    typeMappings = mapOf("AnyType" to "JsonElement")
    importMappings = mapOf("JsonElement" to "kotlinx.serialization.json.JsonElement")
    // Only the Kotlin sources are kept; the generator's own build files, docs and tests aren't.
    generateApiTests = false
    generateModelTests = false
    generateApiDocumentation = false
    generateModelDocumentation = false
    cleanupOutput = true
}

val generatedSources = tasks.named("openApiGenerate").map { generatedClientDirectory.get().dir("src/commonMain/kotlin") }

tasks.register<Sync>("generateApiClient") {
    group = "openapi tools"
    description = "Regenerates the committed API client from packages/contracts/openapi.json."
    from(generatedSources)
    into(committedSourcesDirectory)
}

/** Fails when the committed client differs from what the generator writes now. */
abstract class CheckApiClient : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val generated: DirectoryProperty

    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val committed: DirectoryProperty

    @TaskAction
    fun check() {
        val generatedFiles = filesByPath(generated.get().asFile)
        val committedFiles = filesByPath(committed.get().asFile)
        val differences =
            (generatedFiles.keys + committedFiles.keys).sorted().mapNotNull { path ->
                when {
                    path !in committedFiles -> "missing: $path"
                    path !in generatedFiles -> "not generated: $path"
                    !generatedFiles.getValue(path).readBytes().contentEquals(committedFiles.getValue(path).readBytes()) ->
                        "changed: $path"
                    else -> null
                }
            }
        if (differences.isNotEmpty()) {
            throw GradleException(
                "The API client in apps/mobile/api-client is stale. Run `pnpm mobile:api` and commit the result.\n" +
                    differences.take(MAX_LISTED_DIFFERENCES).joinToString("\n") +
                    if (differences.size > MAX_LISTED_DIFFERENCES) "\n… and ${differences.size - MAX_LISTED_DIFFERENCES} more" else "",
            )
        }
    }

    private fun filesByPath(directory: java.io.File): Map<String, java.io.File> =
        directory
            .walkTopDown()
            .filter { it.isFile }
            .associateBy { it.relativeTo(directory).invariantSeparatorsPath }

    private companion object {
        const val MAX_LISTED_DIFFERENCES = 20
    }
}

tasks.register<CheckApiClient>("checkApiClient") {
    group = "verification"
    description = "Fails when the committed API client differs from a fresh generation."
    generated.set(layout.dir(generatedSources.map { it.asFile }))
    committed.set(committedSourcesDirectory)
}
