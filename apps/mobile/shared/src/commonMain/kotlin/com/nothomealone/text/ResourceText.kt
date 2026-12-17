package com.nothomealone.text

import androidx.compose.runtime.Composable
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.ResourceEnvironment
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * A text made of string resources and the texts in their placeholders, read in a language only when shown:
 * [resolve] in composition, or with a [ResourceEnvironment] where there is none, as a test does. So a
 * text such as a repeat's summary is put together once and read the same way in both.
 */
sealed interface ResourceText {
    /** Text as it is, such as a number. */
    data class Plain(
        val text: String,
    ) : ResourceText

    data class Single(
        val resource: StringResource,
        val arguments: List<ResourceText> = emptyList(),
    ) : ResourceText

    /** The form of [resource] that [quantity] picks in the language. */
    data class Plural(
        val resource: PluralStringResource,
        val quantity: Int,
        val arguments: List<ResourceText> = emptyList(),
    ) : ResourceText

    /** [parts] one after another, [separator] between them, as a list of weekdays. */
    data class Joined(
        val parts: List<ResourceText>,
        val separator: String,
    ) : ResourceText
}

/** The text in the language the app shows. */
@Composable
fun ResourceText.resolve(): String =
    when (this) {
        is ResourceText.Plain -> text
        is ResourceText.Single -> stringResource(resource, *arguments.map { it.resolve() }.toTypedArray())
        is ResourceText.Plural -> pluralStringResource(resource, quantity, *arguments.map { it.resolve() }.toTypedArray())
        is ResourceText.Joined -> parts.map { it.resolve() }.joinToString(separator)
    }

/** The text in [environment]'s language. */
suspend fun ResourceText.resolve(environment: ResourceEnvironment): String =
    when (this) {
        is ResourceText.Plain -> {
            text
        }

        is ResourceText.Single -> {
            getString(environment, resource, *arguments.map { it.resolve(environment) }.toTypedArray())
        }

        is ResourceText.Plural -> {
            getPluralString(environment, resource, quantity, *arguments.map { it.resolve(environment) }.toTypedArray())
        }

        is ResourceText.Joined -> {
            parts.map { it.resolve(environment) }.joinToString(separator)
        }
    }
