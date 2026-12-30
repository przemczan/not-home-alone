package com.nothomealone.location.turnon

import androidx.compose.runtime.Composable
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** One sentence about what uses the member's location, for each mix of reminders and integrations. */
internal class LocationUsesWords(
    val both: PluralStringResource,
    val reminders: PluralStringResource,
    val integrations: StringResource,
)

/** The sentence of [words] for these uses; null for none. */
@Composable
internal fun LocationUses.text(words: LocationUsesWords): String? =
    when {
        reminders > 0 -> pluralStringResource(if (integrations) words.both else words.reminders, reminders, reminders)
        integrations -> stringResource(words.integrations)
        else -> null
    }
