package com.nothomealone.states

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_states_check_connection
import com.nothomealone.resources.mobile_states_server_error
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.StringResource
import kotlin.time.Instant

/** Why a load failed: the server answered with an error, or the phone couldn't reach it. */
fun loadErrorReason(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.mobile_states_server_error else Res.string.mobile_states_check_connection

/** [instant] as the clock in [timeZone] showed it, as `08:30`. */
fun clockTime(
    instant: Instant,
    timeZone: TimeZone,
): String = clockText(instant.toLocalDateTime(timeZone).time)
