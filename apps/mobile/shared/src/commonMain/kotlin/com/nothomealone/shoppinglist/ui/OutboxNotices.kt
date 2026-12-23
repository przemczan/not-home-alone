package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_offline_sent
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import org.jetbrains.compose.resources.getPluralString

/** The member's outbox as one list's screens show it. */
data class OutboxStatus(
    /** How many changes wait to be sent. */
    val waiting: Int = 0,
    val sending: OutboxSending = OutboxSending.Idle,
    /** The changes the server didn't apply, named until dismissed. */
    val dropped: List<DroppedChange> = emptyList(),
)

internal fun ShoppingRepository.outboxStatus(): Flow<OutboxStatus> = combine(waitingChangeCount, sending, droppedChanges, ::OutboxStatus)

/** "Back online. {{count}} changes sent." on [snackbar] each time the outbox has [sent] changes. */
@Composable
internal fun SentNotices(
    sent: Flow<Int>,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(sent, snackbar) {
        sent.collect { count -> snackbar.show(getPluralString(Res.plurals.shopping_list_offline_sent, count, count)) }
    }
}
