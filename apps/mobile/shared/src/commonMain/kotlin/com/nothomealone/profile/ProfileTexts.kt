package com.nothomealone.profile

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_colours_blue
import com.nothomealone.resources.common_colours_green
import com.nothomealone.resources.common_colours_orange
import com.nothomealone.resources.common_colours_pink
import com.nothomealone.resources.common_colours_red
import com.nothomealone.resources.common_colours_teal
import com.nothomealone.resources.common_colours_violet
import com.nothomealone.resources.common_colours_yellow
import com.nothomealone.resources.common_languages_en
import com.nothomealone.resources.common_languages_pl
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.today.monthName
import kotlinx.datetime.Month
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** A language of the app by its own name, as the web lists them. */
@Composable
internal fun languageName(language: String): String =
    when (language) {
        "en" -> stringResource(Res.string.common_languages_en)
        "pl" -> stringResource(Res.string.common_languages_pl)
        else -> language
    }

/** "3 May", or "3 May 1990" with the year. */
@Composable
internal fun birthdayText(birthday: Birthday): String {
    val dayAndMonth =
        stringResource(
            Res.string.mobile_notifications_day_and_month,
            birthday.day.toString(),
            stringResource(monthName(Month(birthday.month))),
        )
    return birthday.year?.let { "$dayAndMonth $it" } ?: dayAndMonth
}

/** The member colour's name, as `common.colours`. */
internal fun colourName(colour: String): StringResource =
    when (colour) {
        "red" -> Res.string.common_colours_red
        "orange" -> Res.string.common_colours_orange
        "yellow" -> Res.string.common_colours_yellow
        "green" -> Res.string.common_colours_green
        "blue" -> Res.string.common_colours_blue
        "violet" -> Res.string.common_colours_violet
        "pink" -> Res.string.common_colours_pink
        else -> Res.string.common_colours_teal
    }
