package com.nothomealone.location.places

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_places_kilometres
import com.nothomealone.resources.location_places_metres
import org.jetbrains.compose.resources.stringResource

/** A place's radius as the design says it: "150 m", and "1 km" at the most. */
@Composable
fun radiusText(metres: Int): String =
    if (metres >= METRES_PER_KILOMETRE && metres % METRES_PER_KILOMETRE == 0) {
        stringResource(Res.string.location_places_kilometres, (metres / METRES_PER_KILOMETRE).toString())
    } else {
        stringResource(Res.string.location_places_metres, metres.toString())
    }

/** Between the parts of a place's line: "150 m · 4 alerts on". */
internal const val LINE_SEPARATOR = " · "

private const val METRES_PER_KILOMETRE = 1000
