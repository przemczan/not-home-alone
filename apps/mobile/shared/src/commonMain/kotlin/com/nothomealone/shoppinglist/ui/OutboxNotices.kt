package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.ShellBanner
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_offline_sending
import com.nothomealone.resources.shopping_list_offline_sent
import com.nothomealone.shoppinglist.data.DroppedChange
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.ui.components.OfflineBanner
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.pluralStringResource
import org.koin.compose.koinInject

/** The member's outbox as one list's screens show it (design 6.7, 6.8). */
data class OutboxStatus(
    /** How many changes wait to be sent. */
    val waiting: Int = 0,
    val sending: OutboxSending = OutboxSending.Idle,
    /** The changes the server didn't apply, named until dismissed. */
    val dropped: List<DroppedChange> = emptyList(),
)

internal fun ShoppingRepository.outboxStatus(): Flow<OutboxStatus> = combine(waitingChangeCount, sending, droppedChanges, ::OutboxStatus)

/** "Sending {{count}} changes…" under every tab root's top bar while the outbox goes out (design 6.8). */
internal object OutboxSendingBanner : ShellBanner {
    @Composable
    override fun Content() {
        val repository = koinInject<ShoppingRepository>()
        val sending by repository.sending.collectAsStateWithLifecycle()
        (sending as? OutboxSending.Sending)?.let {
            OfflineBanner(
                text = pluralStringResource(Res.plurals.shopping_list_offline_sending, it.count, it.count),
                sending = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/** "Back online. {{count}} changes sent." on [snackbar] each time the outbox has [sent] changes (design 6.8). */
@Composable
internal fun SentNotices(
    sent: Flow<Int>,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(sent, snackbar) {
        sent.collect { count -> snackbar.show(getPluralString(Res.plurals.shopping_list_offline_sent, count, count)) }
    }
}
