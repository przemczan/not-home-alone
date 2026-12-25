package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.shopping_list_dropped_dismiss
import com.nothomealone.resources.shopping_list_dropped_message
import com.nothomealone.resources.shopping_list_offline_sending
import com.nothomealone.resources.shopping_list_screens_dropped
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.offlineStatus
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * A shopping screen's status line: what is being sent, offline with what waits to be sent, couldn't load,
 * [loading], else what [ready] says. [state] from the phone's copy ([fromOfflineCopy]) counts as offline, as
 * the server can't be reached.
 */
@Composable
internal fun shoppingStatus(
    state: LoadState<*>,
    offline: Boolean,
    fromOfflineCopy: Boolean,
    outbox: OutboxStatus,
    loading: StringResource,
    ready: @Composable () -> String,
): ScreenStatus {
    val sending = outbox.sending
    val content = state as? LoadState.Content
    val loadedAt = content?.takeIf { !fromOfflineCopy }?.let { clockTime(it.loadedAt, TimeZone.currentSystemDefault()) }
    return when {
        sending is OutboxSending.Sending -> {
            ScreenStatus(pluralStringResource(Res.plurals.shopping_list_offline_sending, sending.count, sending.count), StatusDot.Live)
        }

        offline || fromOfflineCopy -> {
            offlineStatus(asOf = loadedAt, toSend = outbox.waiting)
        }

        state is LoadState.Error -> {
            couldNotLoadStatus()
        }

        content == null -> {
            gettingStatus(loading)
        }

        content.staleError != null -> {
            couldNotLoadStatus(asOf = loadedAt)
        }

        else -> {
            ScreenStatus(ready())
        }
    }
}

/** First in the list: how many offline changes the server didn't apply; a tap opens the [droppedChangesPanel]. */
@Composable
internal fun DroppedChangesRow(
    dropped: List<DroppedChange>,
    onOpen: () -> Unit,
) {
    ScreenRow(
        title = pluralStringResource(Res.plurals.shopping_list_screens_dropped, dropped.size, dropped.size),
        supporting = dropped.joinToString(", ") { it.itemName },
        lead = { LeadTile(Res.drawable.ic_triangle_alert, accent = true) },
        onClick = onOpen,
    )
}

/** The offline changes the server didn't apply, by their items' names, until [onDismiss]. */
@Composable
internal fun droppedChangesPanel(
    dropped: List<DroppedChange>,
    onDismiss: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = pluralStringResource(Res.plurals.shopping_list_screens_dropped, dropped.size, dropped.size)
    val message =
        pluralStringResource(
            Res.plurals.shopping_list_dropped_message,
            dropped.size,
            dropped.size,
            dropped.joinToString(", ") { it.itemName },
        )
    return DockPanel(
        key = "shopping-dropped",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.shopping_list_dropped_dismiss),
                onClick = {
                    onClose()
                    onDismiss()
                },
            )
        },
    ) {
        PanelTitle(title)
        PanelText(message)
    }
}
