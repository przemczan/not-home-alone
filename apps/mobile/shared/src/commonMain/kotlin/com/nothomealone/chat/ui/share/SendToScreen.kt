package com.nothomealone.chat.ui.share

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.ui.ChatNotices
import com.nothomealone.chat.ui.sendtochat.MESSAGE_TEXT_MAX_LENGTH
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_composer_send
import com.nothomealone.resources.chat_screens_go_to_today
import com.nothomealone.resources.chat_screens_load_failed_title
import com.nothomealone.resources.chat_screens_share_not_open
import com.nothomealone.resources.chat_screens_share_not_open_text
import com.nothomealone.resources.chat_screens_share_title
import com.nothomealone.resources.chat_share_add_message
import com.nothomealone.resources.chat_share_send_to
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockMessageRow
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Over whatever the shell showed when another app shared something: [SendToContent] wired to [viewModel]. Once sent,
 * Send to goes and the conversation opens at the Chat tab, where the files show until they are uploaded. The cross
 * and both Backs drop the share, and the activity goes back to the app that shared.
 */
@Composable
internal fun SendToScreen(
    navigator: ShellNavigator,
    viewModel: SendToViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ChatNotices(notices = viewModel.notices, snackbar = snackbar)
    LaunchedEffect(viewModel) {
        viewModel.opened.collect { conversationId ->
            // Off the tab it was pushed over first, so that tab doesn't keep it for its next visit.
            navigator.back()
            navigator.openModule(ModuleKeys.CHAT)
            navigator.push(ConversationRoute(conversationId))
        }
    }
    val close = {
        viewModel.onClose()
        navigator.back()
    }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = close,
    )
    SendToContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            SendToActions(
                onClose = close,
                onRefresh = viewModel::refresh,
                onPick = viewModel::onPick,
                onSend = viewModel::onSend,
                onGoToToday = {
                    viewModel.onGoToToday()
                    navigator.back()
                    navigator.openLink("/")
                },
            ),
    )
}

/** What Send to's controls do: [SendToScreen] wires them; tests pass only those they follow. */
internal class SendToActions(
    val onClose: () -> Unit = {},
    /** "Try again" on the conversations. */
    val onRefresh: suspend () -> Unit = {},
    val onPick: (conversationId: String) -> Unit = {},
    /** Send, with the message as typed. */
    val onSend: (message: String) -> Unit = {},
    val onGoToToday: () -> Unit = {},
)

/**
 * Send to as drawn from [uiState]: what is coming, the conversations to pick one from, and the dock with the message,
 * which starts as the shared text, and Send. With chat off or view only, it says there is nowhere to send it.
 */
@Composable
internal fun SendToContent(
    uiState: SendToUiState,
    actions: SendToActions,
    snackbar: SnackbarHostState,
) {
    val failed = !uiState.nowhereToSend && uiState.chats.conversations is LoadState.Error
    ScreenLayout(
        title = stringResource(Res.string.chat_screens_share_title),
        status = if (failed) couldNotLoadStatus() else uiState.items?.let { sharedStatus(it) },
        onBack = actions.onClose,
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar) {
                when {
                    uiState.nowhereToSend -> {
                        DockButtonRow(
                            text = stringResource(Res.string.chat_screens_go_to_today),
                            icon = Res.drawable.ic_house,
                            onClick = actions.onGoToToday,
                            main = false,
                        )
                    }

                    failed -> {
                        TryAgainRow(onRefresh = actions.onRefresh)
                    }

                    else -> {
                        MessageRow(uiState, actions)
                    }
                }
            }
        },
    ) { padding ->
        if (uiState.nowhereToSend) {
            ScreenMessage(
                icon = Res.drawable.ic_message_circle,
                title = stringResource(Res.string.chat_screens_share_not_open),
                text = stringResource(Res.string.chat_screens_share_not_open_text),
                padding = padding,
            )
        } else {
            SharedAndChats(uiState, onPick = actions.onPick, padding = padding)
        }
    }
}

@Composable
private fun MessageRow(
    uiState: SendToUiState,
    actions: SendToActions,
) {
    // A new share starts from its own text.
    val message = remember(uiState.items) { TextFieldState(uiState.items?.text.orEmpty()) }
    val typed = message.text.toString()
    DockMessageRow(
        state = message,
        placeholder = stringResource(Res.string.chat_share_add_message),
        onClose = actions.onClose,
        sendLabel = stringResource(Res.string.chat_composer_send),
        onSend = { actions.onSend(typed) },
        sendEnabled = uiState.canSend(typed),
        enabled = uiState.items != null,
        maxLength = MESSAGE_TEXT_MAX_LENGTH,
    )
}

/** What is coming, then the conversations in their states: loading, failed, or one to pick. */
@Composable
private fun SharedAndChats(
    uiState: SendToUiState,
    onPick: (conversationId: String) -> Unit,
    padding: PaddingValues,
) {
    val chats = uiState.chats
    LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = padding) {
        uiState.items?.let { items -> item(key = "shared") { SharedContentRows(items) } }
        if (chats.conversations is LoadState.Error) {
            item(key = "failed") {
                EmptyMessage(
                    icon = Res.drawable.ic_message_circle,
                    title = stringResource(Res.string.chat_screens_load_failed_title),
                    text = stringResource(loadErrorReason(chats.conversations.cause)),
                )
            }
            return@LazyColumn
        }
        item(key = "send-to") { SectionTitle(stringResource(Res.string.chat_share_send_to)) }
        val conversations = chats.loaded
        if (conversations == null || uiState.access == ChatAccess.Checking) {
            item(key = "loading") { PartLoading() }
            return@LazyColumn
        }
        items(conversations, key = { it.id }) { conversation ->
            ChatPickRow(
                conversation = conversation,
                chats = chats,
                picked = conversation.id == uiState.chosen?.id,
                onPick = { onPick(conversation.id) },
                detailed = true,
            )
        }
    }
}
