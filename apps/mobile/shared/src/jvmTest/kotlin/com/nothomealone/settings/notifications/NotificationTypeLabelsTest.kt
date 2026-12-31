package com.nothomealone.settings.notifications

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Every notification type the server declares has its name on the settings page in the app.
 *
 * The server builds its type registry only with a database (apps/server/src/platform/notifications/
 * notification-types.test.ts), so this test reads the declarations' TypeScript instead: each `settingsLabelKey`
 * the server's sources give a type, or its `titleKey` in a file declaring a type without one, as the server
 * names such a type by its title. A key built from a template, such as `notifications.${keyName}.settingsLabel`,
 * stands for every key of that shape in the translations, so a new type is covered whatever its name. Each key
 * must exist in the translations and resolve, through the app's own lookup, to a string resource; a key matching
 * nothing fails the test rather than being skipped. Each module with types must also have the name its group
 * is titled with. It runs in a Gradle task of its own, `notificationTypeLabelsTest`, which has these sources as its
 * inputs, so a change there runs it (shared/build.gradle.kts).
 */
class NotificationTypeLabelsTest {
    private val repository: File =
        generateSequence(File("").absoluteFile) { it.parentFile }.firstOrNull { File(it, "pnpm-workspace.yaml").exists() }
            ?: fail("The repository's root, with pnpm-workspace.yaml, isn't above ${File("").absolutePath}")

    /** Every translation key in English, by namespace, nested keys joined with dots. */
    private val translations: Map<String, Set<String>> =
        File(repository, "packages/translations/locales/en")
            .listFiles { file -> file.extension == "json" }
            .orEmpty()
            .associate { file -> file.nameWithoutExtension to keysOf(Json.parseToJsonElement(file.readText()).jsonObject) }

    private val declarations: List<File> =
        File(repository, "apps/server/src")
            .walkTopDown()
            .filter { it.isFile && it.name.endsWith(".ts") && !it.name.endsWith(".test.ts") && "test-support" !in it.path }
            .toList()

    @Test
    fun everyDeclaredTypeHasItsSettingsLabel() {
        val labels = declarations.flatMap { file -> labelKeysOf(file).map { file to it } }
        assertTrue(labels.any { (_, key) -> key.contains("settingsLabel") }, "No settingsLabelKey found in apps/server/src")
        assertTrue(translations.isNotEmpty(), "No translations found")

        val unmatched = mutableListOf<String>()
        val unresolved = mutableListOf<String>()
        val namespaces = mutableSetOf<String>()
        labels.forEach { (file, key) ->
            val pattern = keyPattern(key)
            // The platform's types are in its own namespace, a module's in the module's.
            val platform = "${File.separator}platform${File.separator}" in file.path
            val matches =
                translations
                    .filterKeys { (it == PLATFORM_NAMESPACE) == platform }
                    .flatMap { (namespace, keys) -> keys.filter(pattern::matches).map { namespace to it } }
            if (matches.isEmpty()) unmatched += "${file.name}: $key"
            matches.forEach { (namespace, match) ->
                namespaces += namespace
                if (typeLabel(namespace, match) == null) unresolved += "$namespace:$match"
            }
        }

        assertTrue(unmatched.isEmpty(), "These label keys aren't in the translations: $unmatched")
        assertTrue(unresolved.isEmpty(), "These labels have no string resource: $unresolved")
        val unnamed = (namespaces - PLATFORM_NAMESPACE).filter { moduleName(it) == null }
        assertTrue(unnamed.isEmpty(), "These modules have no name for their group: $unnamed")
    }

    @Test
    fun theAdminAlertsAndAModulesTypesResolve() {
        listOf(
            "notifications" to "types.backup-failed",
            "chat" to "notifications.mention.settingsLabel",
            "tasks" to "notifications.taskGiven.settingsLabel",
        ).forEach { (namespace, key) -> assertTrue(typeLabel(namespace, key) != null, "$namespace:$key") }
        assertTrue(moduleName("shopping-list") != null)
        assertTrue(moduleName("not-a-module") == null)
    }

    /** The label keys [file] declares: its settings labels, and its titles when a type there has no settings label. */
    private fun labelKeysOf(file: File): List<String> {
        val text = file.readText()
        val settingsLabels = keysAfter("settingsLabelKey", text)
        val titles = keysAfter("titleKey", text)
        return if (titles.size > settingsLabels.size) settingsLabels + titles else settingsLabels
    }

    /** Each string or template literal after `[property]:`. */
    private fun keysAfter(
        property: String,
        text: String,
    ): List<String> = Regex("""\b$property:\s*(["'`])(.*?)\1""").findAll(text).map { it.groupValues[2] }.toList()

    /** A key with `${…}` parts matching any one segment there. */
    private fun keyPattern(key: String): Regex = Regex(key.split(Regex("""\$\{[^}]*}""")).joinToString("""[^.]+""") { Regex.escape(it) })

    private fun keysOf(
        node: JsonObject,
        prefix: String = "",
    ): Set<String> =
        node.entries
            .flatMap { (name, value) ->
                when (value) {
                    is JsonObject -> keysOf(value, "$prefix$name.")
                    is JsonPrimitive -> listOf("$prefix$name")
                    else -> emptyList()
                }
            }.toSet()

    private companion object {
        const val PLATFORM_NAMESPACE = "notifications"
    }
}
