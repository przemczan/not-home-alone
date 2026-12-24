package com.nothomealone.chat.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.otherMembers
import com.nothomealone.chat.ui.ConversationsViewModel
import com.nothomealone.chat.ui.NewConversationActions
import com.nothomealone.chat.ui.newChatPanel
import com.nothomealone.chat.ui.newRoomPanel
import com.nothomealone.chat.ui.showNotice
import com.nothomealone.modules.TodayAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_today_message
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.koin.compose.viewmodel.koinViewModel

/** A message from Today's dock: the Chat tab's New chat, for a member with edit on Chat, as there. */
object MessageTodayAdding : TodayAdding {
    override val order: Int = 5

    override val label: StringResource = Res.string.chat_today_message

    override val icon: DrawableResource = Res.drawable.ic_message_circle

    @Composable
    override fun form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel? = newConversationPanel(navigator, snackbar, onClosed, koinViewModel())
}

/**
 * New chat, then the new room's form in its place: the chat made or picked opens over Today. It is [onClosed] then, or
 * once its panel closed with none being made; one that couldn't be made says so on [snackbar].
 */
@Composable
internal fun newConversationPanel(
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    onClosed: () -> Unit,
    viewModel: ConversationsViewModel,
): DockPanel? {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val others = remember(uiState.members, uiState.viewerId) { otherMembers(uiState.members, uiState.viewerId) }
    var makingRoom by remember { mutableStateOf(false) }
    // The panel closes as soon as something is picked, before the server answered with the chat to open.
    var closed by remember { mutableStateOf(false) }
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
    LaunchedEffect(closed, making) { if (closed && !making) onClosed() }
    if (closed) return null

    fun make(start: () -> Unit) {
        closed = true
        making = true
        start()
    }
    return if (makingRoom) {
        newRoomPanel(
            name = "",
            others = others,
            actions =
                NewConversationActions(
                    onCreateRoom = { name -> make { viewModel.onCreateRoom(name) } },
                    onCreatePrivateRoom = { name, memberIds -> make { viewModel.onCreatePrivateRoom(name, memberIds) } },
                ),
            onClose = { closed = true },
        )
    } else {
        newChatPanel(
            others = others,
            onPick = { member -> make { viewModel.onOpenDirectMessage(member.id) } },
            onMakeRoom = { makingRoom = true },
            onClose = { closed = true },
        )
    }
}
