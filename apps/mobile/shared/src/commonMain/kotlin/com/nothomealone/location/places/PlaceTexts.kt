package com.nothomealone.location.places

import androidx.compose.runtime.Composable
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.language.LocalAppLanguage
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_places_kilometres
import com.nothomealone.resources.location_places_metres
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt

/** A place's radius as the design says it: "150 m", and "1 km" at the most. */
@Composable
fun radiusText(metres: Int): String =
    if (metres >= METRES_PER_KILOMETRE && metres % METRES_PER_KILOMETRE == 0) {
        stringResource(Res.string.location_places_kilometres, (metres / METRES_PER_KILOMETRE).toString())
    } else {
        stringResource(Res.string.location_places_metres, metres.toString())
    }

/** How far a search result is: "600 m" in tens of metres under 1 km, then "1.2 km" in tenths, with Polish's decimal comma. */
@Composable
fun distanceText(metres: Double): String {
    if (metres < METRES_PER_KILOMETRE - DISTANCE_STEP / 2) {
        val rounded = ((metres / DISTANCE_STEP).roundToInt() * DISTANCE_STEP).coerceAtLeast(DISTANCE_STEP)
        return stringResource(Res.string.location_places_metres, rounded.toString())
    }
    val language = LocalAppLanguage.current ?: Locale.current.language
    return stringResource(Res.string.location_places_kilometres, kilometresText(metres, language))
}

/** [metres] in kilometres to a tenth, as [language] writes it: "1.2", "1,2" in Polish, "3" for a whole one. */
fun kilometresText(
    metres: Double,
    language: String,
): String {
    val tenths = (metres / (METRES_PER_KILOMETRE / TENTHS)).roundToInt()
    val whole = tenths / TENTHS
    val fraction = tenths % TENTHS
    val separator = if (language.startsWith("pl")) "," else "."
    return if (fraction == 0) "$whole" else "$whole$separator$fraction"
}

/** Between the parts of a place's line: "150 m · 4 alerts on". */
internal const val LINE_SEPARATOR = " · "

private const val METRES_PER_KILOMETRE = 1000
private const val TENTHS = 10
private const val DISTANCE_STEP = 10
