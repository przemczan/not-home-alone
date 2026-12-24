package com.nothomealone.notifications

import com.nothomealone.resources.Res
import com.nothomealone.resources.allPluralStringResources
import com.nothomealone.resources.allStringResources
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.resources.mobile_notifications_day_month_and_year
import com.nothomealone.resources.mobile_notifications_fallback_title
import com.nothomealone.resources.mobile_today_date
import com.nothomealone.text.ArgumentFormat
import com.nothomealone.text.TextArgument
import com.nothomealone.text.textArgumentsOf
import com.nothomealone.today.monthName
import com.nothomealone.today.weekdayName
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.ResourceEnvironment
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString
import kotlin.math.abs
import kotlin.math.roundToLong
import kotlin.time.Instant

/** A notification's title and body in the member's language; [body] is null for a title alone. */
data class NotificationText(
    val title: String,
    val body: String?,
)

/** The string resource a translation key names, as i18next picks it by `context` and `count`. */
internal sealed interface TextLookup {
    val name: String

    data class Single(
        override val name: String,
        val resource: StringResource,
    ) : TextLookup

    data class Plural(
        override val name: String,
        val resource: PluralStringResource,
        val quantity: Int,
    ) : TextLookup
}

/**
 * Renders [notification]'s title and body from the string resources, as the web's i18next does from the same
 * translations: `<namespace>.<key>`, with the `context` param's variant first, the plural the `count` param
 * picks, and the other params in the placeholders by name. A title the app has no text for, as from a server
 * newer than the app, reads "New notification"; such a body is left out.
 */
suspend fun notificationText(
    notification: Notification,
    environment: ResourceEnvironment,
    language: String,
): NotificationText {
    val params = notification.params
    val title =
        lookUpText(notification.namespace, notification.titleKey, params)?.let { render(it, params, environment, language) }
            ?: getString(environment, Res.string.mobile_notifications_fallback_title)
    val body =
        notification.bodyKey
            ?.let { lookUpText(notification.namespace, it, params) }
            ?.let { render(it, params, environment, language) }
    return NotificationText(title = title, body = body)
}

/** The resource name of [key] in [namespace], as packages/translations/scripts/mobile-strings.ts names it. */
internal fun resourceNameOf(
    namespace: String,
    key: String,
): String = (listOf(namespace) + key.split('.')).joinToString("_") { snakeCase(it) }

internal fun lookUpText(
    namespace: String,
    key: String,
    params: Map<String, Any>,
    strings: Map<String, StringResource> = Res.allStringResources,
    plurals: Map<String, PluralStringResource> = Res.allPluralStringResources,
): TextLookup? {
    val base = resourceNameOf(namespace, key)
    val context = (params[CONTEXT] as? String)?.takeIf { it.isNotEmpty() }
    val candidates = listOfNotNull(context?.let { "${base}_${snakeCase(it)}" }, base)
    val count = params[COUNT]?.let(::quantityOf)
    return candidates.firstNotNullOfOrNull { name ->
        val plural = plurals[name]
        when {
            plural != null && count != null -> TextLookup.Plural(name, plural, count)
            else -> strings[name]?.let { TextLookup.Single(name, it) }
        }
    }
}

private suspend fun render(
    lookup: TextLookup,
    params: Map<String, Any>,
    environment: ResourceEnvironment,
    language: String,
): String {
    val arguments = textArgumentsOf(lookup.name).map { formatArgument(it, params[it.name], environment, language) }.toTypedArray()
    return when (lookup) {
        is TextLookup.Single -> getString(environment, lookup.resource, *arguments)
        is TextLookup.Plural -> getPluralString(environment, lookup.resource, lookup.quantity, *arguments)
    }
}

/** [value] as the text shows it; a missing one shows nothing rather than its placeholder. */
internal suspend fun formatArgument(
    argument: TextArgument,
    value: Any?,
    environment: ResourceEnvironment,
    language: String,
): String {
    if (value == null) return ""
    return when (val format = argument.format) {
        is ArgumentFormat.DateTime -> {
            formatDate(value, format, environment)
        }

        ArgumentFormat.Number -> {
            (value as? Double ?: value.toString().toDoubleOrNull())?.let { formatNumber(it, language) }
                ?: value.toString()
        }

        ArgumentFormat.Plain -> {
            if (value is Double) formatNumber(value, language) else value.toString()
        }
    }
}

/**
 * A date param as "Tuesday 15 December", "15 December" when the text names no weekday, or "15 December 2026"
 * when it names the year.
 */
private suspend fun formatDate(
    value: Any,
    format: ArgumentFormat.DateTime,
    environment: ResourceEnvironment,
): String {
    val date = dateOf(value) ?: return value.toString()
    val day = date.day.toString()
    val month = getString(environment, monthName(date.month))
    return when {
        format.withWeekday -> {
            getString(environment, Res.string.mobile_today_date, getString(environment, weekdayName(date.dayOfWeek)), day, month)
        }

        format.withYear -> {
            getString(environment, Res.string.mobile_notifications_day_month_and_year, day, month, date.year.toString())
        }

        else -> {
            getString(environment, Res.string.mobile_notifications_day_and_month, day, month)
        }
    }
}

/** The day of a date param: `2026-12-15`, or its UTC midnight in milliseconds, as a number or its JSON text. */
private fun dateOf(value: Any): LocalDate? {
    val milliseconds = value as? Double ?: value.toString().toDoubleOrNull()
    if (milliseconds != null) return Instant.fromEpochMilliseconds(milliseconds.toLong()).toLocalDateTime(TimeZone.UTC).date
    return runCatching { LocalDate.parse(value.toString().take(ISO_DATE_LENGTH)) }.getOrNull()
}

/** A whole number as it is, others to two decimals at most, with Polish's decimal comma. */
internal fun formatNumber(
    value: Double,
    language: String,
): String {
    if (value == value.roundToLong().toDouble() && abs(value) < WHOLE_LIMIT) return value.roundToLong().toString()
    val hundredths = (value * HUNDRED).roundToLong()
    val sign = if (hundredths < 0) "-" else ""
    val whole = abs(hundredths) / HUNDRED.toLong()
    val fraction = (abs(hundredths) % HUNDRED.toLong()).toString().padStart(2, '0').trimEnd('0')
    if (fraction.isEmpty()) return "$sign$whole"
    val separator = if (language == "pl") "," else "."
    return "$sign$whole$separator$fraction"
}

private fun quantityOf(value: Any): Int? =
    when (value) {
        is Double -> value.toInt()
        else -> value.toString().toDoubleOrNull()?.toInt()
    }

private fun snakeCase(segment: String): String =
    segment
        .replace('-', '_')
        .replace(Regex("([a-z0-9])([A-Z])"), "$1_$2")
        .lowercase()

private const val CONTEXT = "context"
private const val COUNT = "count"
private const val ISO_DATE_LENGTH = 10
private const val HUNDRED = 100.0
private const val WHOLE_LIMIT = 1e15
