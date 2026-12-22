package com.nothomealone.chat.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.otherMembers
import com.nothomealone.chat.ui.ConversationsViewModel
import com.nothomealone.chat.ui.NewConversationActions
import com.nothomealone.chat.ui.NewConversationLayer
import com.nothomealone.chat.ui.rememberNewConversationState
import com.nothomealone.chat.ui.showNotice
import com.nothomealone.modules.TodayAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_today_message
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.koin.compose.viewmodel.koinViewModel

/** A message from Today's dock: the Chat tab's New conversation, for a member with edit on Chat, as there. */
object MessageTodayAdding : TodayAdding {
    override val order: Int = 5

    override val label: StringResource = Res.string.chat_today_message

    override val icon: DrawableResource = Res.drawable.ic_message_circle

    @Composable
    override fun form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel? {
        NewConversationForm(navigator, snackbar, onClosed, koinViewModel())
        return null
    }
}

/**
 * New conversation, open from the start: the conversation made or picked opens over Today. It is [onClosed] then, or
 * once its sheets closed with none being made; one that couldn't be made says so on [snackbar].
 */
@Composable
internal fun NewConversationForm(
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    onClosed: () -> Unit,
    viewModel: ConversationsViewModel,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val others = remember(uiState.members, uiState.viewerId) { otherMembers(uiState.members, uiState.viewerId) }
    val sheets = rememberNewConversationState()
    // The sheets close as soon as something is picked, before the server answered with the conversation to open.
    var making by remember { mutableStateOf(false) }
    // The screen's, as Today takes this form away while the snackbar still shows.
    val screenScope = LocalLifecycleOwner.current.lifecycleScope
    LaunchedEffect(viewModel) {
        viewModel.opened.collect { conversationId ->
            onClosed()
            navigator.push(ConversationRoute(conversationId))
        }
    }
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            making = false
            screenScope.launch { snackbar.showNotice(notice) }
        }
    }
    LaunchedEffect(sheets) {
        sheets.open()
        snapshotFlow { sheets.isOpen || making }.first { busy -> !busy }
        onClosed()
    }
    NewConversationLayer(
        state = sheets,
        others = others,
        actions =
            NewConversationActions(
                onCreateRoom = { name ->
                    making = true
                    viewModel.onCreateRoom(name)
                },
                onCreatePrivateRoom = { name, memberIds ->
                    making = true
                    viewModel.onCreatePrivateRoom(name, memberIds)
                },
                onOpenDirectMessage = { memberId ->
                    making = true
                    viewModel.onOpenDirectMessage(memberId)
                },
            ),
    )
}
