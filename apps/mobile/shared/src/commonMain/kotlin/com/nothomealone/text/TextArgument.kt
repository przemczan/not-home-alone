package com.nothomealone.text

/**
 * One argument of a string resource, as packages/translations/scripts/mobile-strings.ts lists it in
 * [textArguments]: its [name] in the translation, and how the app formats its value before passing it.
 */
data class TextArgument(
    val name: String,
    val format: ArgumentFormat = ArgumentFormat.Plain,
)

/** How the app formats an argument's value, as i18next's formatter in the translation says. */
sealed interface ArgumentFormat {
    /** As it comes. */
    data object Plain : ArgumentFormat

    /** `{{x, number}}`: a number in the member's language. */
    data object Number : ArgumentFormat

    /** `{{x, datetime(…)}}`: a date, with i18next's [options], such as `weekday: long; day: numeric`. */
    data class DateTime(
        val options: String,
    ) : ArgumentFormat {
        /** Whether the options name the weekday, as "Tuesday 15 December" does. */
        val withWeekday: Boolean get() = names("weekday")

        /** Whether the options name the year, as "12 May 2027" does. */
        val withYear: Boolean get() = names("year")

        private fun names(option: String): Boolean = options.split(';').any { it.substringBefore(':').trim() == option }
    }
}

/** The arguments of the string resource [name], in the order its placeholders number them; none when it has none. */
fun textArgumentsOf(name: String): List<TextArgument> = textArguments[name].orEmpty()
