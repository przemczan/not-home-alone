package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.data.seenByOf
import com.nothomealone.chat.ui.components.viewerImages
import com.nothomealone.chat.upload.PickedFile
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_conversation_load_failed
import com.nothomealone.resources.chat_messages_copied
import com.nothomealone.resources.chat_viewer_sent_at
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.mentions.plainMessageText
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Instant

/**
 * Design 7.2: one conversation, [ConversationContent] wired to its [ConversationViewModel], which marks
 * it read while the screen is resumed; failures and copies show as snackbars, and a direct message opened
 * from an avatar is pushed at once.
 */
@Composable
fun ConversationScreen(
    conversationId: String,
    navigator: ShellNavigator,
) {
    val viewModel: ConversationViewModel = koinViewModel(key = conversationId) { parametersOf(conversationId) }
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val draft by viewModel.draft.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    ChatNotices(notices = viewModel.notices, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.opened.collect { navigator.push(ConversationRoute(it)) } }
    LifecycleResumeEffect(viewModel) {
        viewModel.onResumed()
        onPauseOrDispose { viewModel.onPaused() }
    }
    ConversationContent(
        uiState = uiState,
        draft = draft,
        now = viewModel.now(),
        snackbar = snackbar,
        actions =
            conversationActionsOf(viewModel, onBack = navigator::back, onOpenLink = navigator::openLink) { text ->
                scope.launch {
                    clipboard.setClipEntry(plainTextClipEntry(text))
                    // Android 13 and later confirm a copy themselves.
                    if (!systemConfirmsCopy) snackbar.show(getString(Res.string.chat_messages_copied))
                }
            },
    )
}

/**
 * The screen's actions on [viewModel]; [onOpenLink] opens a message's linked item over the conversation, and
 * [onCopy] puts a message's text on the clipboard.
 */
internal fun conversationActionsOf(
    viewModel: ConversationViewModel,
    onBack: () -> Unit,
    onOpenLink: (path: String) -> Unit,
    onCopy: (String) -> Unit,
) = ConversationScreenActions(
    onBack = onBack,
    onOpenLink = onOpenLink,
    onRefresh = viewModel::refresh,
    onLoadOlder = viewModel::loadOlder,
    onValueChange = viewModel::onValueChange,
    onSend = viewModel::onSend,
    onCancelReply = viewModel::onCancelReply,
    onCancelEdit = viewModel::onCancelEdit,
    onReply = viewModel::onReply,
    onEdit = viewModel::onEdit,
    onCopy = onCopy,
    onTogglePin = viewModel::onTogglePin,
    onDelete = viewModel::onDelete,
    onToggleReaction = viewModel::onToggleReaction,
    onPicked = viewModel::onPicked,
    onNoCameraApp = viewModel::onNoCameraApp,
    onRetryUpload = viewModel::onRetryUpload,
    onRemoveUpload = viewModel::onRemoveUpload,
    onDownload = viewModel::onDownload,
    onShare = viewModel::onShare,
    onOpenDirectMessage = viewModel::onOpenDirectMessage,
)

/** What the conversation screen's controls do: [ConversationScreen] wires them; tests pass only those they follow. */
internal class ConversationScreenActions(
    val onBack: () -> Unit = {},
    /** A tap on a link the member may open, with its path: the item's screen is pushed over the conversation. */
    val onOpenLink: (path: String) -> Unit = {},
    /** "Try again" on the conversation or its messages. */
    val onRefresh: suspend () -> Unit = {},
    val onLoadOlder: () -> Unit = {},
    val onValueChange: (MentionValue) -> Unit = {},
    val onSend: () -> Unit = {},
    val onCancelReply: () -> Unit = {},
    val onCancelEdit: () -> Unit = {},
    val onReply: (Message) -> Unit = {},
    /** Edit, with what names the message's mentions. */
    val onEdit: (Message, nameOf: (String) -> String) -> Unit = { _, _ -> },
    /** Copy, with the message's text as it reads, each mention as `@Name`. */
    val onCopy: (String) -> Unit = {},
    val onTogglePin: (Message) -> Unit = {},
    val onDelete: (Message) -> Unit = {},
    val onToggleReaction: (Message, String) -> Unit = { _, _ -> },
    /** Files taken or picked through the attach sheet. */
    val onPicked: (List<PickedFile>) -> Unit = {},
    val onNoCameraApp: () -> Unit = {},
    val onRetryUpload: (uploadId: String) -> Unit = {},
    val onRemoveUpload: (uploadId: String) -> Unit = {},
    /** A file's original saved on the phone, from its bubble or the image viewer. */
    val onDownload: (MessageFile) -> Unit = {},
    /** The image viewer's Share. */
    val onShare: (MessageFile) -> Unit = {},
    /** A tap on another active member's avatar by their message: the direct message with them opens. */
    val onOpenDirectMessage: (Member) -> Unit = {},
)

/**
 * The conversation as drawn from [uiState] and [draft] (design 7.2, 7.3, 7.9): the top bar, the pinned
 * strip, the messages, who is typing and the composer, or why there is none; one that is gone says so.
 * Over it all, a message's images in the viewer (design 7.7) once one is tapped, and the snackbars above
 * both. Day labels are told against [now] in [timeZone].
 */
@Composable
internal fun ConversationContent(
    uiState: ConversationUiState,
    draft: ComposerDraft,
    now: Instant,
    actions: ConversationScreenActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val conversation = (uiState.conversation as? LoadState.Content)?.data
    // The message whose images the viewer shows, and at which one; kept as the screen is recreated.
    var viewedMessageId by rememberSaveable { mutableStateOf<String?>(null) }
    var viewedIndex by rememberSaveable { mutableIntStateOf(0) }
    val onOpenImage = { message: Message, index: Int ->
        viewedMessageId = message.id
        viewedIndex = index
    }
    Box(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        // Under the viewer the conversation stays as it was, but screen readers don't reach it.
        val covered = if (viewedMessageId != null) Modifier.clearAndSetSemantics {} else Modifier
        Column(modifier = Modifier.fillMaxSize().then(covered)) {
            TopBar(
                title = conversation?.let { conversationName(it, uiState.members, uiState.viewerId) }.orEmpty(),
                subtitle = conversation?.let { conversationSubtitle(it) },
                navigation = { TopBarBackButton(onClick = actions.onBack) },
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                if (isGone(uiState.conversation)) {
                    ConversationGone(onBack = actions.onBack)
                } else {
                    ScreenState(
                        state = uiState.conversation,
                        errorTitle = stringResource(Res.string.chat_conversation_load_failed),
                        onRetry = actions.onRefresh,
                        skeleton = { ConversationLoading() },
                        timeZone = timeZone,
                    ) { loaded ->
                        ConversationBody(loaded, uiState, draft, now, actions, snackbar, timeZone, onOpenImage)
                    }
                }
            }
        }
        viewedMessageId?.let { messageId ->
            ViewedImages(
                messageId = messageId,
                index = viewedIndex,
                uiState = uiState,
                now = now,
                timeZone = timeZone,
                actions = actions,
                onPageChange = { viewedIndex = it },
                onClose = { viewedMessageId = null },
            )
        }
        SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
    }
}

/**
 * The viewer over the screen for the message [messageId]'s images, from the one at [index]. It closes by
 * itself once the message is gone or has no image left, as when it is deleted meanwhile.
 */
@Composable
private fun ViewedImages(
    messageId: String,
    index: Int,
    uiState: ConversationUiState,
    now: Instant,
    timeZone: TimeZone,
    actions: ConversationScreenActions,
    onPageChange: (Int) -> Unit,
    onClose: () -> Unit,
) {
    val messages = (uiState.messages as? LoadState.Content)?.data?.messages
    val message = messages?.firstOrNull { it.id == messageId }
    val images = message?.let { viewerImages(it.files) }.orEmpty()
    // While the messages load again, as after a refresh, the viewer stays; once they are loaded without it, it goes.
    val gone = messages != null && images.isEmpty()
    LaunchedEffect(gone) { if (gone) onClose() }
    if (message == null || images.isEmpty()) return
    val nameOf = rememberNameOf(uiState.members)
    val sent = message.createdAt.toLocalDateTime(timeZone).date
    val today = remember(now, timeZone) { now.toLocalDateTime(timeZone).date }
    ImageViewer(
        images = images,
        initialIndex = index,
        sender = nameOf(message.authorId),
        sentAt = stringResource(Res.string.chat_viewer_sent_at, dayLabel(sent, today), clockTime(message.createdAt, timeZone)),
        onPageChange = onPageChange,
        onShare = actions.onShare,
        onDownload = actions.onDownload,
        onClose = onClose,
    )
}

/** The loaded conversation: its pins, messages, typing line and composer, and the layers over them. */
@Composable
private fun ConversationBody(
    conversation: Conversation,
    uiState: ConversationUiState,
    draft: ComposerDraft,
    now: Instant,
    actions: ConversationScreenActions,
    snackbar: SnackbarHostState,
    timeZone: TimeZone,
    onOpenImage: (Message, index: Int) -> Unit,
) {
    val nameOf = rememberNameOf(uiState.members)
    val people =
        remember(
            uiState.members,
            uiState.viewerId,
            nameOf,
        ) { MessagePeople(uiState.members.associateBy { it.id }, uiState.viewerId, nameOf) }
    val mayWrite = conversation.can.post && !conversation.closed
    val jump = rememberMessageJumpState()
    val messageActions = rememberMessageActionsState()
    val pinsSheet = rememberBottomSheetState()
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    Column(modifier = Modifier.fillMaxSize()) {
        PinnedStrip(pins = uiState.pins, nameOf = nameOf, onOpen = { scope.launch { pinsSheet.show() } })
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Messages(
                conversation = conversation,
                uiState = uiState,
                people = people,
                now = now,
                timeZone = timeZone,
                jump = jump,
                liftedId = messageActions.lifted?.message?.id,
                actions =
                    MessageRowActions(
                        onLongPress = { message, top ->
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            messageActions.lift(message, top)
                        },
                        onReply = if (mayWrite) actions.onReply else null,
                        onToggleReaction = actions.onToggleReaction,
                        onLoadOlder = actions.onLoadOlder,
                        onOpenImage = onOpenImage,
                        onDownload = actions.onDownload,
                        onOpenLink = actions.onOpenLink,
                        // In a direct message the other member's is the one already open.
                        onOpenDirectMessage = actions.onOpenDirectMessage.takeIf { conversation.kind != ConversationKind.Direct },
                    ),
                onRetry = actions.onRefresh,
            )
        }
        TypingLine(names = uiState.typing.map(nameOf))
        ComposerArea(conversation, uiState, draft, people, actions)
    }
    PinnedMessagesSheet(
        state = pinsSheet,
        pins = uiState.pins,
        nameOf = nameOf,
        onShow = jump::jumpTo,
        onUnpin = actions.onTogglePin,
        onOpenLink = actions.onOpenLink,
    )
    MessageActionsLayer(
        state = messageActions,
        people = people,
        timeZone = timeZone,
        mayWrite = mayWrite,
        actions =
            MessageActions(
                onReply = actions.onReply,
                onCopy = { actions.onCopy(plainMessageText(it.text, nameOf)) },
                onTogglePin = actions.onTogglePin,
                onEdit = { actions.onEdit(it, nameOf) },
                onDelete = actions.onDelete,
                onToggleReaction = actions.onToggleReaction,
            ),
    )
}

/** The messages in their states: loading, failed, none yet, or the list. */
@Composable
private fun Messages(
    conversation: Conversation,
    uiState: ConversationUiState,
    people: MessagePeople,
    now: Instant,
    timeZone: TimeZone,
    jump: MessageJumpState,
    liftedId: String?,
    actions: MessageRowActions,
    onRetry: suspend () -> Unit,
) {
    ScreenState(
        state = uiState.messages,
        errorTitle = stringResource(Res.string.chat_conversation_load_failed),
        onRetry = onRetry,
        skeleton = { ConversationLoading() },
        isEmpty = { it.messages.isEmpty() },
        empty = { NoMessagesYet(conversation, people) },
        timeZone = timeZone,
    ) { loaded: ConversationMessages ->
        val items = rememberItems(loaded, uiState, timeZone)
        MessageList(
            model = MessageListModel(items, loaded.hasOlder, uiState.loadingOlder, uiState.anchorFixed, liftedId, uiState.saving),
            people = people,
            today = remember(now, timeZone) { now.toLocalDateTime(timeZone).date },
            timeZone = timeZone,
            jump = jump,
            actions = actions,
        )
    }
}

@Composable
private fun rememberItems(
    loaded: ConversationMessages,
    uiState: ConversationUiState,
    timeZone: TimeZone,
): List<ConversationItem> =
    remember(loaded.messages, uiState.newMessagesFrom, uiState.readPositions, uiState.members, uiState.viewerId, timeZone) {
        val active =
            uiState.members
                .filter { it.state == MemberState.Active }
                .map { it.id }
                .toSet()
        val seenBy = seenByOf(loaded.messages, uiState.readPositions, uiState.viewerId, active)
        conversationItems(loaded.messages, uiState.newMessagesFrom, seenBy, timeZone)
    }

/** Whether the conversation is no longer the member's to see: deleted, or they left it. */
private fun isGone(state: LoadState<Conversation>): Boolean {
    val cause = (state as? LoadState.Error)?.cause
    return cause is ApiProblemException && cause.problem.type == NOT_FOUND
}

private const val NOT_FOUND = "/problems/not-found"
