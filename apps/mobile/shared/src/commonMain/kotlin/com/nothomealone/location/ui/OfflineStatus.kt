package com.nothomealone.location.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.states.OfflineState
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.offlineStatus
import kotlinx.datetime.TimeZone
import org.koin.compose.koinInject

/** The status line of a screen that shows [shown] while the phone is offline, and since when; null while online. */
@Composable
internal fun rememberOfflineStatus(
    shown: LoadState<*>,
    offlineState: OfflineState = koinInject(),
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
): ScreenStatus? {
    val offline by remember(offlineState) { offlineState.offline }.collectAsStateWithLifecycle(null)
    val current = offline ?: return null
    val asOf = (shown as? LoadState.Content)?.let { current.since ?: it.loadedAt }
    return offlineStatus(asOf = asOf?.let { clockTime(it, timeZone) })
}
