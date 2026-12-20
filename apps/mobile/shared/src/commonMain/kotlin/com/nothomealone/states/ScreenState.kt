package com.nothomealone.states

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.mobile_states_server_error
import com.nothomealone.resources.mobile_states_stale
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * A screen's content in each of its [LoadState]s (docs/mobile-app/decisions/0017), under its top bar:
 * - Loading: the screen's own [skeleton], shaped like its content (design 11.1);
 * - Content: [content], or [empty] while [isEmpty] says it has nothing (11.2–11.6); after a failed refresh
 *   the content stays, under a banner with when it was loaded and "Try again" (11.8);
 * - Error with nothing loaded: [errorTitle], such as "Couldn't load the notes", why as [errorReason] says, and
 *   "Try again" (11.7).
 *
 * [onRetry] loads again, as the QueryCache's refresh does; the button can't be tapped twice meanwhile.
 */
@Composable
fun <T> ScreenState(
    state: LoadState<T>,
    errorTitle: String,
    onRetry: suspend () -> Unit,
    skeleton: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    isEmpty: (T) -> Boolean = { false },
    empty: @Composable () -> Unit = {},
    errorReason: (Exception) -> StringResource = ::loadErrorReason,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    content: @Composable (T) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var retrying by remember { mutableStateOf(false) }
    val retry: () -> Unit = {
        if (!retrying) {
            retrying = true
            scope.launch {
                try {
                    onRetry()
                } finally {
                    retrying = false
                }
            }
        }
    }
    Box(modifier = modifier) {
        when (state) {
            LoadState.Loading -> {
                skeleton()
            }

            is LoadState.Error -> {
                LoadError(title = errorTitle, reason = errorReason(state.cause), retrying = retrying, onRetry = retry)
            }

            is LoadState.Content -> {
                Column(modifier = Modifier.fillMaxSize()) {
                    if (state.staleError != null) {
                        StaleBanner(loadedAt = state.loadedAt, timeZone = timeZone, retrying = retrying, onRetry = retry)
                    }
                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        if (isEmpty(state.data)) empty() else content(state.data)
                    }
                }
            }
        }
    }
}

/** Design 11.7: what failed, why, and "Try again", in the middle of the screen. */
@Composable
private fun LoadError(
    title: String,
    reason: StringResource,
    retrying: Boolean,
    onRetry: () -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        EmptyState(
            icon = Res.drawable.ic_cloud_off,
            title = title,
            text = stringResource(reason),
            modifier = Modifier.fillMaxWidth(),
            action = {
                Button(
                    text = stringResource(Res.string.mobile_states_try_again),
                    onClick = onRetry,
                    enabled = !retrying,
                    leadingIcon = Res.drawable.ic_rotate_cw,
                )
            },
        )
    }
}

/** Design 11.8: the content is from [loadedAt], as a refresh failed. */
@Composable
private fun StaleBanner(
    loadedAt: Instant,
    timeZone: TimeZone,
    retrying: Boolean,
    onRetry: () -> Unit,
) {
    NoticeBanner(
        icon = Res.drawable.ic_circle_alert,
        text = stringResource(Res.string.mobile_states_stale, clockTime(loadedAt, timeZone)),
        tone = NoticeTone.Warning,
    ) {
        Button(
            text = stringResource(Res.string.mobile_states_try_again),
            onClick = onRetry,
            variant = ButtonVariant.Ghost,
            enabled = !retrying,
        )
    }
}

/** Why a load failed: the server answered with an error, or the phone couldn't reach it. */
fun loadErrorReason(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.mobile_states_server_error else Res.string.common_server_unreachable

/** [instant] as the clock in [timeZone] showed it, as `08:30`. */
fun clockTime(
    instant: Instant,
    timeZone: TimeZone,
): String {
    val time = instant.toLocalDateTime(timeZone).time
    return "${time.hour.toString().padStart(2, '0')}:${time.minute.toString().padStart(2, '0')}"
}
