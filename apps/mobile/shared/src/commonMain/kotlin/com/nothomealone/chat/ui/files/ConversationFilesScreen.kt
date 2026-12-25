package com.nothomealone.chat.ui.files

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.ChatNotices
import com.nothomealone.chat.ui.GoneChatScreen
import com.nothomealone.chat.ui.ViewedPicture
import com.nothomealone.chat.ui.ViewedPictureActions
import com.nothomealone.chat.ui.components.opensInViewer
import com.nothomealone.chat.ui.mayWrite
import com.nothomealone.chat.ui.rememberNameOf
import com.nothomealone.chat.ui.search.NothingFound
import com.nothomealone.chat.ui.search.SEARCH_QUERY_MAX_LENGTH
import com.nothomealone.chat.ui.showChat
import com.nothomealone.chat.ui.status
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_screens_files_load_failed_title
import com.nothomealone.resources.chat_screens_find_file
import com.nothomealone.resources.chat_screens_no_files
import com.nothomealone.resources.chat_screens_no_files_text
import com.nothomealone.resources.chat_screens_no_files_view_only
import com.nothomealone.resources.chat_screens_none_yet
import com.nothomealone.resources.chat_screens_nothing_found
import com.nothomealone.resources.chat_screens_option_files
import com.nothomealone.resources.chat_screens_send_file
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_paperclip
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Instant

/** The files of one chat, pushed from its options: [ConversationFilesContent] wired to its view model. */
@Composable
internal fun ConversationFilesScreen(
    conversationId: String,
    navigator: ShellNavigator,
    viewModel: ConversationFilesViewModel = koinViewModel(key = conversationId) { parametersOf(conversationId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val input = rememberTextFieldState()
    ChatNotices(notices = viewModel.notices, snackbar = snackbar)
    LaunchedEffect(viewModel, input) { snapshotFlow { input.text.toString() }.collect(viewModel::onQuery) }
    RefreshOnReturn(key = viewModel) { viewModel.refresh() }
    ConversationFilesContent(
        uiState = uiState,
        input = input,
        now = viewModel.now(),
        snackbar = snackbar,
        actions =
            ConversationFilesActions(
                onBack = navigator::back,
                onRetry = viewModel::onRetry,
                onLoadMorePhotos = viewModel::onLoadMorePhotos,
                onLoadMoreOthers = viewModel::onLoadMoreOthers,
                onDownload = viewModel.downloads::onDownload,
                onShare = viewModel.downloads::onShare,
                onShowInChat = { messageId ->
                    viewModel.onShowInChat(messageId)
                    navigator.showChat(conversationId)
                },
                onSendFile = {
                    viewModel.onSendFile()
                    navigator.showChat(conversationId)
                },
            ),
    )
}

/** What the files' controls do: [ConversationFilesScreen] wires them; tests pass only those they follow. */
internal class ConversationFilesActions(
    val onBack: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onLoadMorePhotos: () -> Unit = {},
    val onLoadMoreOthers: () -> Unit = {},
    val onDownload: (MessageFile) -> Unit = {},
    val onShare: (MessageFile) -> Unit = {},
    /** A picture's message, from the viewer. */
    val onShowInChat: (messageId: String) -> Unit = {},
    /** "Send a file" in a chat without any. */
    val onSendFile: () -> Unit = {},
)

/**
 * The chat's files, newest first: photos and videos as a grid, the rest as rows. The dock's field finds one by its
 * name; without any file yet, the dock sends the first. Over it all, a picture in the viewer once tapped.
 */
@Composable
internal fun ConversationFilesContent(
    uiState: ConversationFilesUiState,
    input: TextFieldState,
    now: Instant,
    actions: ConversationFilesActions,
    snackbar: SnackbarHostState,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val chat = uiState.chat
    val title = stringResource(Res.string.chat_screens_option_files)
    if (chat.gone) return GoneChatScreen(title, actions.onBack)
    val found = uiState.found
    val failure = uiState.failure
    val nameOf = rememberNameOf(chat.members)
    var viewedFileId by rememberSaveable { mutableStateOf<String?>(null) }
    Box(modifier = Modifier.fillMaxSize()) {
        ScreenLayout(
            title = title,
            // Under the viewer the files stay as they were, but screen readers don't reach them.
            modifier = if (viewedFileId != null) Modifier.clearAndSetSemantics {} else Modifier,
            status = filesStatus(uiState),
            onBack = actions.onBack,
            dock = { dock ->
                Dock(state = dock, snackbar = snackbar) {
                    when {
                        failure != null -> {
                            DockTryAgainRow(onClick = actions.onRetry)
                        }

                        found?.noneSentYet == true && chat.loaded?.mayWrite == true -> {
                            DockButtonRow(
                                text = stringResource(Res.string.chat_screens_send_file),
                                icon = Res.drawable.ic_paperclip,
                                onClick = actions.onSendFile,
                            )
                        }

                        else -> {
                            DockFieldRow(
                                state = input,
                                placeholder = stringResource(Res.string.chat_screens_find_file),
                                maxLength = SEARCH_QUERY_MAX_LENGTH,
                            )
                        }
                    }
                }
            },
        ) { padding ->
            when {
                failure != null -> {
                    FilesFailed(failure, padding)
                }

                found == null -> {
                    ScreenLoading(padding)
                }

                found.noneSentYet -> {
                    NoFilesYet(chat, padding)
                }

                found.total == 0 -> {
                    NothingFound(found.query, padding)
                }

                else -> {
                    FileList(found, uiState.saving, nameOf, now, timeZone, actions, padding, onView = { viewedFileId = it.id })
                }
            }
        }
        val viewed = viewedFileId
        if (viewed != null && found != null) {
            val pictures = remember(found.photos.items) { found.photos.items.filter { it.file.opensInViewer } }
            ViewedPicture(
                pictures = pictures,
                fileId = viewed,
                nameOf = nameOf,
                now = now,
                timeZone = timeZone,
                onView = {
                    viewedFileId = it.file.id
                    // So swiping goes on past the pictures the grid had loaded.
                    if (it == pictures.last()) actions.onLoadMorePhotos()
                },
                snackbar = snackbar,
                actions =
                    ViewedPictureActions(
                        onShowInChat = actions.onShowInChat,
                        onShare = actions.onShare,
                        onDownload = actions.onDownload,
                    ),
                onClose = { viewedFileId = null },
            )
        }
    }
}

@Composable
private fun filesStatus(uiState: ConversationFilesUiState): ScreenStatus {
    val found = uiState.found
    return when {
        uiState.chat.offline -> offlineStatus()
        uiState.failure != null -> couldNotLoadStatus()
        found == null -> uiState.chat.status(detail = null)
        found.noneSentYet -> uiState.chat.status(stringResource(Res.string.chat_screens_none_yet))
        found.total == 0 -> ScreenStatus(stringResource(Res.string.chat_screens_nothing_found))
        else -> uiState.chat.status(pluralStringResource(Res.plurals.chat_files_count, found.total, found.total))
    }
}

@Composable
private fun FilesFailed(
    cause: Exception,
    padding: PaddingValues,
) = ScreenMessage(
    icon = Res.drawable.ic_image,
    title = stringResource(Res.string.chat_screens_files_load_failed_title),
    text = stringResource(loadErrorReason(cause)),
    padding = padding,
)

@Composable
private fun NoFilesYet(
    chat: ChatAbout,
    padding: PaddingValues,
) {
    val text = if (chat.loaded?.mayWrite == true) Res.string.chat_screens_no_files_text else Res.string.chat_screens_no_files_view_only
    ScreenMessage(Res.drawable.ic_image, stringResource(Res.string.chat_screens_no_files), stringResource(text), padding)
}
