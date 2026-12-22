package com.nothomealone.chat.ui.pins

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.ChatNotices
import com.nothomealone.chat.ui.GoneChatScreen
import com.nothomealone.chat.ui.ViewedPicture
import com.nothomealone.chat.ui.ViewedPictureActions
import com.nothomealone.chat.ui.listTime
import com.nothomealone.chat.ui.picturesOf
import com.nothomealone.chat.ui.rememberCopyText
import com.nothomealone.chat.ui.rememberNameOf
import com.nothomealone.chat.ui.search.NothingFound
import com.nothomealone.chat.ui.showChat
import com.nothomealone.chat.ui.status
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_pins_title
import com.nothomealone.resources.chat_screens_find_pinned
import com.nothomealone.resources.chat_screens_load_failed_text
import com.nothomealone.resources.chat_screens_no_pins
import com.nothomealone.resources.chat_screens_no_pins_text
import com.nothomealone.resources.chat_screens_none_yet
import com.nothomealone.resources.chat_screens_pins_load_failed_title
import com.nothomealone.resources.ic_pin
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.text.foldForSearch
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.plainMessageText
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Instant

/** The pinned messages of one chat, pushed from its options and its pinned line: [ConversationPinsContent] wired to its view model. */
@Composable
internal fun ConversationPinsScreen(
    conversationId: String,
    navigator: ShellNavigator,
    viewModel: ConversationPinsViewModel = koinViewModel(key = conversationId) { parametersOf(conversationId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ChatNotices(notices = viewModel.notices, snackbar = snackbar)
    ConversationPinsContent(
        uiState = uiState,
        now = viewModel.now(),
        snackbar = snackbar,
        actions =
            ConversationPinsActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onCopy = rememberCopyText(snackbar),
                onUnpin = viewModel::onUnpin,
                onShowInChat = { messageId ->
                    viewModel.onShowInChat(messageId)
                    navigator.showChat(conversationId)
                },
                onDownload = viewModel.downloads::onDownload,
                onShare = viewModel.downloads::onShare,
                onOpenLink = navigator::openLink,
            ),
    )
}

/** What the pinned messages' controls do: [ConversationPinsScreen] wires them; tests pass only those they follow. */
internal class ConversationPinsActions(
    val onBack: () -> Unit = {},
    /** "Try again". */
    val onRefresh: suspend () -> Unit = {},
    /** With the message's text as it reads, each mention as `@Name`. */
    val onCopy: (String) -> Unit = {},
    val onUnpin: (Message) -> Unit = {},
    val onShowInChat: (messageId: String) -> Unit = {},
    val onDownload: (MessageFile) -> Unit = {},
    val onShare: (MessageFile) -> Unit = {},
    val onOpenLink: (path: String) -> Unit = {},
)

/**
 * The chat's pinned messages, the latest pinned first and each whole. A tap on one opens what can be done with it, and
 * the dock's field narrows them. Over it all, a message's picture in the viewer once tapped.
 */
@Composable
internal fun ConversationPinsContent(
    uiState: ConversationPinsUiState,
    now: Instant,
    actions: ConversationPinsActions,
    snackbar: SnackbarHostState,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val chat = uiState.chat
    val title = stringResource(Res.string.chat_pins_title)
    if (chat.gone) return GoneChatScreen(title, actions.onBack)
    val pins = (uiState.pins as? LoadState.Content)?.data
    val nameOf = rememberNameOf(chat.members)
    val input = rememberTextFieldState()
    var openPinId by remember { mutableStateOf<String?>(null) }
    var viewed by remember { mutableStateOf<ConversationFile?>(null) }
    // As it is now: another member may have unpinned it.
    val open = pins?.firstOrNull { it.message.id == openPinId }
    Box(modifier = Modifier.fillMaxSize()) {
        ScreenLayout(
            title = title,
            modifier = if (viewed != null) Modifier.clearAndSetSemantics {} else Modifier,
            status = chat.status(uiState.pins, pinsStatus(chat, pins), timeZone),
            onBack = actions.onBack,
            dock = { dock ->
                Dock(
                    state = dock,
                    snackbar = snackbar,
                    panel = open?.let { pinPanel(it, chat, nameOf, now, timeZone, actions, onClose = { openPinId = null }) },
                ) {
                    if (uiState.pins is LoadState.Error) {
                        TryAgainRow(onRefresh = actions.onRefresh)
                    } else {
                        DockFieldRow(state = input, placeholder = stringResource(Res.string.chat_screens_find_pinned))
                    }
                }
            },
        ) { padding ->
            val query = input.text.toString().trim()
            val shown = remember(pins, query, nameOf) { pins?.filter { it.matches(query, nameOf) } }
            when {
                uiState.pins is LoadState.Error -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_pin,
                        title = stringResource(Res.string.chat_screens_pins_load_failed_title),
                        text = stringResource(Res.string.chat_screens_load_failed_text),
                        padding = padding,
                    )
                }

                pins == null || shown == null -> {
                    LoadingRows()
                }

                pins.isEmpty() -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_pin,
                        title = stringResource(Res.string.chat_screens_no_pins),
                        text = stringResource(Res.string.chat_screens_no_pins_text),
                        padding = padding,
                    )
                }

                shown.isEmpty() -> {
                    NothingFound(query, padding)
                }

                else -> {
                    LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = padding) {
                        items(shown, key = { it.message.id }) { pin ->
                            PinnedMessage(
                                message = pin.message,
                                chat = chat,
                                nameOf = nameOf,
                                time = listTime(pin.message.createdAt, now, timeZone),
                                saving = uiState.saving,
                                actions = actions,
                                onOptions = { openPinId = pin.message.id },
                                onView = { viewed = it },
                            )
                        }
                    }
                }
            }
        }
        viewed?.let { picture ->
            ViewedPicture(
                pictures = pins?.firstOrNull { it.message.id == picture.messageId }?.let { picturesOf(it.message) }.orEmpty(),
                fileId = picture.file.id,
                nameOf = nameOf,
                now = now,
                timeZone = timeZone,
                onView = { viewed = it },
                snackbar = snackbar,
                actions =
                    ViewedPictureActions(
                        onShowInChat = actions.onShowInChat,
                        onShare = actions.onShare,
                        onDownload = actions.onDownload,
                    ),
                onClose = { viewed = null },
            )
        }
    }
}

@Composable
private fun pinsStatus(
    chat: ChatAbout,
    pins: List<Pin>?,
): ScreenStatus =
    chat.status(
        when {
            pins == null -> null
            pins.isEmpty() -> stringResource(Res.string.chat_screens_none_yet)
            else -> pins.size.toString()
        },
    )

/** Whether [query] is in the message's text, its author's name or one of its files'. */
private fun Pin.matches(
    query: String,
    nameOf: (memberId: String) -> String,
): Boolean {
    val looked = foldForSearch(query)
    val texts = listOf(plainMessageText(message.text, nameOf), nameOf(message.authorId)) + message.files.map { it.name }
    return texts.any { looked in foldForSearch(it) }
}
