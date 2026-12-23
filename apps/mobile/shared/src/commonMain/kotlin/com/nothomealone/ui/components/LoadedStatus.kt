package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.data.cache.LoadState
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** A screen's status line: offline, [getting] it, couldn't load, or what [ready] says of what loaded. */
@Composable
internal fun <T> loadedStatus(
    state: LoadState<T>,
    offline: Boolean,
    timeZone: TimeZone,
    getting: StringResource,
    ready: @Composable (T) -> ScreenStatus,
): ScreenStatus {
    val content = state as? LoadState.Content
    val asOf = content?.let { clockText(it.loadedAt.toLocalDateTime(timeZone).time) }
    return when {
        offline -> offlineStatus(asOf = asOf)
        state == LoadState.Loading -> ScreenStatus(stringResource(getting))
        content == null -> couldNotLoadStatus()
        content.staleError != null -> couldNotLoadStatus(asOf = asOf)
        else -> ready(content.data)
    }
}
