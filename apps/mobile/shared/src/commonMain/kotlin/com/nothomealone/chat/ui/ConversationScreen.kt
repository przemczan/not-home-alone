package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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
import com.nothomealone.chat.data.directMessagePartner
import com.nothomealone.chat.data.seenByOf
import com.nothomealone.chat.ui.components.BeingSentActions
import com.nothomealone.chat.ui.components.isShown
import com.nothomealone.chat.ui.poll.PollEvent
import com.nothomealone.chat.ui.poll.PollForm
import com.nothomealone.chat.ui.poll.pollFormPanel
import com.nothomealone.chat.ui.poll.rememberPollEvent
import com.nothomealone.chat.upload.FilesBeingSent
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.isNotFound
import com.nothomealone.files.CameraAnswer
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_direct_say_hi
import com.nothomealone.resources.chat_direct_start
import com.nothomealone.resources.chat_room_empty_family
import com.nothomealone.resources.chat_room_empty_private
import com.nothomealone.resources.chat_screens_getting_chat
import com.nothomealone.resources.chat_screens_messages_load_failed_title
import com.nothomealone.resources.chat_screens_new_count
import com.nothomealone.resources.chat_screens_no_messages_yet
import com.nothomealone.resources.chat_screens_not_sent_title
import com.nothomealone.resources.chat_screens_sending_files
import com.nothomealone.resources.ic_chevron_up
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.newevent.rememberNewEvent
import com.nothomealone.states.clockTime
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.mentions.plainMessageText
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Instant

/**
 * One chat, [ConversationContent] wired to its [ConversationViewModel], which marks it read while the screen is
 * resumed; failures and copies show as snackbars, a direct message opened from an avatar is pushed at once,
 * and leaving or deleting the chat goes back.
 */
@Composable
fun ConversationScreen(
    conversationId: String,
    navigator: ShellNavigator,
) {
    val viewModel: ConversationViewModel = koinViewModel(key = conversationId) { parametersOf(conversationId) }
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val draft by viewModel.draft.collectAsStateWithLifecycle()
    val pollForm by viewModel.pollForm.collectAsStateWithLifecycle()
    val openedPollEvent by viewModel.pollEvent.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ChatNotices(notices = viewModel.notices, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.directMessages.opened.collect { navigator.push(ConversationRoute(it)) } }
    LaunchedEffect(viewModel) { viewModel.gone.collect { navigator.back() } }
    LifecycleResumeEffect(viewModel) {
        viewModel.onResumed()
        onPauseOrDispose { viewModel.onPaused() }
    }
    ConversationContent(
        uiState = uiState,
        draft = draft,
        now = viewModel.now(),
        snackbar = snackbar,
        pollForm = pollForm,
        pollEvent =
            rememberPollEvent(
                offered = rememberNewEvent(),
                opened = openedPollEvent,
                onOpened = viewModel::onPollEvent,
                messages = uiState.loadedMessages,
                navigator = navigator,
                snackbar = snackbar,
            ),
        actions =
            conversationActionsOf(
                viewModel,
                onBack = navigator::back,
                onOpenLink = navigator::openLink,
                links = conversationLinksTo(navigator),
                onCopy = rememberCopyText(snackbar),
            ),
    )
}

/**
 * The screen's actions on [viewModel]; [onOpenLink] opens a message's linked item over the conversation, [links]
 * the chat's other screens, and [onCopy] puts a message's text on the clipboard.
 */
internal fun conversationActionsOf(
    viewModel: ConversationViewModel,
    onBack: () -> Unit,
    onOpenLink: (path: String) -> Unit,
    links: ConversationLinks = ConversationLinks(),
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
    onNewPoll = viewModel::onNewPoll,
    onSendPoll = viewModel::onSendPoll,
    onClosePollForm = viewModel::onClosePollForm,
    onVote = viewModel::onVote,
    onClosePoll = viewModel::onClosePoll,
    onCameraUnavailable = viewModel::onCameraUnavailable,
    onRetryUpload = viewModel::onRetryUpload,
    onRemoveUpload = viewModel::onRemoveUpload,
    onRetryFiles = viewModel::onRetryFiles,
    onDownload = viewModel.downloads::onDownload,
    onShare = viewModel.downloads::onShare,
    onOpenDirectMessage = viewModel.directMessages::onOpen,
    onRequestTaken = viewModel::onRequestTaken,
    onAttachRequestTaken = viewModel::onAttachRequestTaken,
    conversation = viewModel.changes.actions(),
    links = links,
)

/** What the conversation screen's controls do: [ConversationScreen] wires them; tests pass only those they follow. */
internal class ConversationScreenActions(
    val onBack: () -> Unit = {},
    /** A tap on a link the member may open, with its path: the item's screen is pushed over the conversation. */
    val onOpenLink: (path: String) -> Unit = {},
    /** "Try again" on the conversation or its messages. */
    val onRefresh: suspend () -> Unit = {},
    val onLoadOlder: (far: Boolean) -> Unit = {},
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
    /** Files taken or picked through the attach panel. */
    val onPicked: (List<PickedFile>) -> Unit = {},
    val onCameraUnavailable: (CameraAnswer) -> Unit = {},
    /** The attach panel's "New poll", and the form's own acts. */
    val onNewPoll: () -> Unit = {},
    val onSendPoll: () -> Unit = {},
    val onClosePollForm: () -> Unit = {},
    /** A tap on an option of a message's poll. */
    val onVote: (Message, optionId: String) -> Unit = { _, _ -> },
    /** "Close the poll", once the member said yes. */
    val onClosePoll: (Message) -> Unit = {},
    val onRetryUpload: (uploadId: String) -> Unit = {},
    val onRemoveUpload: (uploadId: String) -> Unit = {},
    val onRetryFiles: () -> Unit = {},
    /** A file's original saved on the phone, from its bubble or the image viewer. */
    val onDownload: (MessageFile) -> Unit = {},
    /** The image viewer's "Share outside the app". */
    val onShare: (MessageFile) -> Unit = {},
    /** A tap on another active member's avatar by their message: the direct message with them opens. */
    val onOpenDirectMessage: (Member) -> Unit = {},
    /** The list is on its way to the message another screen asked for. */
    val onRequestTaken: (messageId: String) -> Unit = {},
    /** The attach panel another screen asked for is open. */
    val onAttachRequestTaken: () -> Unit = {},
    /** What the chat's options change. */
    val conversation: ConversationActions = ConversationActions(),
    /** The screens the chat's options lead to. */
    val links: ConversationLinks = ConversationLinks(),
)

/** What is open over the chat's dock. */
private sealed interface OpenPanel {
    data object Attach : OpenPanel

    data class OfChat(
        val panel: ConversationPanel,
    ) : OpenPanel

    data class OfMessage(
        val messageId: String,
        val panel: MessagePanel,
    ) : OpenPanel
}

/**
 * The chat as drawn from [uiState] and [draft]: the header with who is typing or what is being sent, the message
 * pinned last, the messages, and the dock to write in, or why the member can't. Over it all, a message's
 * images in the viewer once one is tapped. A new poll's [pollForm] takes the dock's panel while it is written, and
 * so does the event made from a poll ([pollEvent]). Day labels are told against [now] in [timeZone].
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
    pollForm: PollForm? = null,
    pollEvent: PollEvent = PollEvent(),
) {
    val conversation = (uiState.conversation as? LoadState.Content)?.data
    val gone = uiState.conversation.isNotFound()
    val nameOf = rememberNameOf(uiState.members)
    val people =
        remember(uiState.members, uiState.viewerId, nameOf) {
            MessagePeople(uiState.members.associateBy { it.id }, uiState.viewerId, nameOf)
        }
    // The message whose images the viewer shows, and at which one; kept as the screen is recreated.
    var viewedMessageId by rememberSaveable { mutableStateOf<String?>(null) }
    var viewedIndex by rememberSaveable { mutableIntStateOf(0) }
    var panel by remember { mutableStateOf<OpenPanel?>(null) }
    val jump = rememberMessageJumpState()
    val newMessagesSeen = rememberSaveable(uiState.newMessagesFrom, saver = NewMessagesSeen.Saver) { NewMessagesSeen() }
    LaunchedEffect(uiState.requestedMessageId) {
        uiState.requestedMessageId?.let {
            jump.jumpTo(it)
            actions.onRequestTaken(it)
        }
    }
    LaunchedEffect(uiState.attachRequested) {
        if (uiState.attachRequested) {
            panel = OpenPanel.Attach
            actions.onAttachRequestTaken()
        }
    }
    val onOpenPins = actions.links.onOpenPins
    val today = remember(now, timeZone) { now.toLocalDateTime(timeZone).date }
    Box(modifier = modifier.fillMaxSize()) {
        ScreenLayout(
            title = conversation?.let { conversationName(it, uiState.members, uiState.viewerId) }.orEmpty(),
            // Under the viewer the chat stays as it was, but screen readers don't reach it.
            modifier = if (viewedMessageId != null) Modifier.clearAndSetSemantics {} else Modifier,
            status = if (gone) null else conversationStatus(uiState, nameOf, timeZone),
            onBack = actions.onBack,
            // At large text the title needs the room, and the options still lead to the members.
            trailing =
                if (conversation == null || gone || conversation.kind == ConversationKind.Direct || largeText) {
                    null
                } else {
                    { ConversationFaces(conversation, uiState) }
                },
            filters =
                if (conversation == null || gone || onOpenPins == null || uiState.pins.isEmpty()) {
                    null
                } else {
                    { PinnedLine(pins = uiState.pins, nameOf = nameOf, onOpen = { onOpenPins(conversation) }) }
                },
            dock = { dock ->
                Dock(
                    state = dock,
                    // Whatever becomes of the chat meanwhile, a half-filled event stays.
                    panel =
                        pollEvent.panel ?: conversation?.takeUnless { gone }?.let {
                            pollForm?.let { form -> pollFormPanel(form, today, actions.onSendPoll, actions.onClosePollForm) }
                                ?: openPanel(
                                    panel,
                                    it,
                                    uiState,
                                    draft,
                                    people,
                                    today,
                                    timeZone,
                                    actions,
                                    pollEvent,
                                ) { next -> panel = next }
                        },
                    nextStep = newMessagesStep(uiState, newMessagesSeen, jump),
                    snackbar = snackbar,
                ) {
                    when {
                        gone -> {
                            BackToChatsRow(actions.onBack)
                        }

                        uiState.conversation is LoadState.Error || uiState.messages is LoadState.Error -> {
                            TryAgainRow(onRefresh = actions.onRefresh)
                        }

                        else -> {
                            ConversationDockRow(
                                conversation = conversation,
                                uiState = uiState,
                                draft = draft,
                                mayPoll = mayPoll(uiState, draft),
                                people = people,
                                actions = actions,
                                onAttach = { panel = OpenPanel.Attach },
                                onOptions = { panel = OpenPanel.OfChat(ConversationPanel.Options) },
                            )
                        }
                    }
                }
            },
        ) { padding ->
            Messages(
                uiState = uiState,
                gone = gone,
                people = people,
                now = now,
                timeZone = timeZone,
                jump = jump,
                newMessagesSeen = newMessagesSeen,
                padding = padding,
                actions =
                    MessageRowActions(
                        onOptions = { panel = OpenPanel.OfMessage(it.id, MessagePanel.Options) },
                        onReply = actions.onReply.takeIf { conversation?.mayWrite == true },
                        onToggleReaction = actions.onToggleReaction,
                        onLoadOlder = actions.onLoadOlder,
                        onOpenImage = { message, index ->
                            viewedMessageId = message.id
                            viewedIndex = index
                        },
                        onDownload = actions.onDownload,
                        onOpenLink = actions.onOpenLink,
                        // Opening one needs edit on chat; in a direct message the other member's is the one already open.
                        onOpenDirectMessage =
                            actions.onOpenDirectMessage.takeIf {
                                conversation?.mayWrite == true && conversation.kind != ConversationKind.Direct
                            },
                        sending = BeingSentActions(actions.onRetryUpload, actions.onRemoveUpload, actions.onRetryFiles),
                        onVote = actions.onVote,
                        onWhoVoted = { panel = OpenPanel.OfMessage(it.id, MessagePanel.WhoVoted) },
                        newEvent = pollEvent.offered,
                        onMakeEvent = { message ->
                            val winners = message.poll?.winners.orEmpty()
                            when (winners.size) {
                                0 -> {}

                                1 -> {
                                    pollEvent.onMake(message, winners.single())
                                }

                                else -> {
                                    panel = OpenPanel.OfMessage(message.id, MessagePanel.PickDate)
                                }
                            }
                        },
                    ),
            )
        }
        viewedMessageId?.let { messageId ->
            ViewedImages(
                messageId = messageId,
                index = viewedIndex,
                uiState = uiState,
                now = now,
                timeZone = timeZone,
                snackbar = snackbar,
                actions = actions,
                onShowInChat = jump::jumpTo,
                onPageChange = { viewedIndex = it },
                onClose = { viewedMessageId = null },
            )
        }
    }
}

/** Whether the member may post in it now; nobody may once the other member of a direct message was removed. */
internal val Conversation.mayWrite: Boolean get() = can.post && !closed

private val ConversationUiState.loadedMessages: List<Message>? get() = (messages as? LoadState.Content)?.data?.messages

/** Whether "New poll" is offered: a poll is neither a reply nor an edit, and is sent at once. */
private fun mayPoll(
    uiState: ConversationUiState,
    draft: ComposerDraft,
): Boolean = !uiState.offline && draft.replyTo == null && draft.editing == null

/** The header's one line: what is wrong first, then what is being sent, who is typing, and else what chat it is. */
@Composable
private fun conversationStatus(
    uiState: ConversationUiState,
    nameOf: (String) -> String,
    timeZone: TimeZone,
): ScreenStatus {
    val content = uiState.conversation as? LoadState.Content
    val messages = uiState.messages as? LoadState.Content
    val typing = typingText(uiState.typing.map(nameOf))
    return when {
        uiState.offline -> {
            offlineStatus(asOf = messages?.let { clockTime(it.loadedAt, timeZone) })
        }

        uiState.conversation is LoadState.Error || uiState.messages is LoadState.Error -> {
            couldNotLoadStatus()
        }

        content == null -> {
            gettingStatus(Res.string.chat_screens_getting_chat)
        }

        messages?.staleError != null -> {
            couldNotLoadStatus(asOf = clockTime(messages.loadedAt, timeZone))
        }

        else -> {
            sendingStatus(uiState.beingSent)
                ?: ScreenStatus(typing ?: conversationSubtitle(content.data), StatusDot.Live.takeIf { typing != null })
        }
    }
}

/** "Sending 2 of 4", or that they didn't go through once only the member can move them on; null with none on the way. */
@Composable
private fun sendingStatus(files: FilesBeingSent): ScreenStatus? {
    val uploads = files.uploads
    if (uploads.isEmpty()) return null
    val done = uploads.count { it.state is UploadState.Uploaded }
    val failed = uploads.count { it.state is UploadState.Failed }
    return if (files.postFailed || (failed > 0 && done + failed == uploads.size)) {
        ScreenStatus(stringResource(Res.string.chat_screens_not_sent_title), StatusDot.Warning)
    } else {
        val current = (done + 1).coerceAtMost(uploads.size)
        ScreenStatus(stringResource(Res.string.chat_screens_sending_files, current.toString(), uploads.size.toString()), StatusDot.Live)
    }
}

/** Who is in the chat, at the header's end; the whole family in General and in a family room. */
@Composable
private fun ConversationFaces(
    conversation: Conversation,
    uiState: ConversationUiState,
) {
    val everyone = conversation.kind != ConversationKind.PrivateRoom
    val faces =
        uiState.members
            .filter { it.state == MemberState.Active && (everyone || it.id in conversation.memberIds) }
            .map { AvatarStackMember(it.displayName, memberColor(it.colour), it.avatarUrl) }
    AvatarStack(members = faces, ring = NhaTheme.colors.page)
}

/** "128 new" until the member has seen where the unread messages began. */
@Composable
private fun newMessagesStep(
    uiState: ConversationUiState,
    seen: NewMessagesSeen,
    jump: MessageJumpState,
): DockNextStep? {
    val from = uiState.newMessagesFrom
    if (from == null || uiState.newMessagesCount == 0 || !seen.waiting) return null
    return DockNextStep(
        text = stringResource(Res.string.chat_screens_new_count, uiState.newMessagesCount.toString()),
        // Up, as they are above what shows.
        icon = Res.drawable.ic_chevron_up,
        onClick = { jump.jumpTo(from) },
    )
}

@Composable
private fun openPanel(
    open: OpenPanel?,
    conversation: Conversation,
    uiState: ConversationUiState,
    draft: ComposerDraft,
    people: MessagePeople,
    today: LocalDate,
    timeZone: TimeZone,
    actions: ConversationScreenActions,
    pollEvent: PollEvent,
    onOpen: (OpenPanel?) -> Unit,
): DockPanel? {
    val attach = rememberAttachActions(actions, filesLeft = MAX_FILES_PER_MESSAGE - uiState.beingSent.uploads.size)
    return when (open) {
        null -> {
            null
        }

        OpenPanel.Attach -> {
            attachPanel(attach, onNewPoll = actions.onNewPoll.takeIf { mayPoll(uiState, draft) }, onClose = { onOpen(null) })
        }

        is OpenPanel.OfChat -> {
            conversationPanel(
                panel = open.panel,
                conversation = conversation,
                name = conversationName(conversation, uiState.members, uiState.viewerId),
                others = uiState.members.filter { it.state == MemberState.Active && it.id != uiState.viewerId },
                needsConnection = uiState.offline,
                actions = actions.conversation,
                links = actions.links,
                onPanel = { next -> onOpen(next?.let(OpenPanel::OfChat)) },
            )
        }

        is OpenPanel.OfMessage -> {
            // Deleted meanwhile, it has no options left.
            val message = uiState.loadedMessages?.firstOrNull { it.id == open.messageId && !it.deleted }
            LaunchedEffect(message == null) { if (message == null) onOpen(null) }
            message?.let {
                messagePanel(
                    panel = open.panel,
                    about =
                        MessageInPanel(
                            message = it,
                            author = people.nameOf(it.authorId),
                            sentAt = clockTime(it.createdAt, timeZone),
                            given = reactedBy(it, uiState.viewerId),
                            mayWrite = conversation.mayWrite,
                            needsConnection = uiState.offline,
                            people = people,
                            today = today,
                        ),
                    actions =
                        MessageActions(
                            onReply = actions.onReply,
                            onCopy = { copied -> actions.onCopy(plainMessageText(copied.text, people.nameOf)) },
                            onTogglePin = actions.onTogglePin,
                            onEdit = { edited -> actions.onEdit(edited, people.nameOf) },
                            onDelete = actions.onDelete,
                            onToggleReaction = actions.onToggleReaction,
                            onClosePoll = actions.onClosePoll,
                            onPickDate = pollEvent.onMake,
                        ),
                    onPanel = { next -> onOpen(next?.let { OpenPanel.OfMessage(open.messageId, it) }) },
                )
            }
        }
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
    snackbar: SnackbarHostState,
    actions: ConversationScreenActions,
    onShowInChat: (messageId: String) -> Unit,
    onPageChange: (Int) -> Unit,
    onClose: () -> Unit,
) {
    val messages = uiState.loadedMessages
    val message = messages?.firstOrNull { it.id == messageId }
    val images = remember(message) { message?.let(::picturesOf).orEmpty() }
    // While the messages load again, as after a refresh, the viewer stays; once they are loaded without it, it goes.
    val gone = messages != null && images.isEmpty()
    LaunchedEffect(gone) { if (gone) onClose() }
    if (message == null || images.isEmpty()) return
    val mayWrite = (uiState.conversation as? LoadState.Content)?.data?.mayWrite == true
    ViewedPicture(
        pictures = images,
        fileId = images[index.coerceAtMost(images.lastIndex)].file.id,
        nameOf = rememberNameOf(uiState.members),
        now = now,
        timeZone = timeZone,
        onView = { onPageChange(images.indexOf(it)) },
        snackbar = snackbar,
        actions =
            ViewedPictureActions(
                onReply = { actions.onReply(message) }.takeIf { mayWrite && message.can.reply },
                onShowInChat = onShowInChat,
                onShare = actions.onShare,
                onDownload = actions.onDownload,
            ),
        onClose = onClose,
    )
}

/** The messages in their states: gone, loading, failed, none yet, or the list. */
@Composable
private fun Messages(
    uiState: ConversationUiState,
    gone: Boolean,
    people: MessagePeople,
    now: Instant,
    timeZone: TimeZone,
    jump: MessageJumpState,
    newMessagesSeen: NewMessagesSeen,
    padding: PaddingValues,
    actions: MessageRowActions,
) {
    val conversation = (uiState.conversation as? LoadState.Content)?.data
    val loaded = (uiState.messages as? LoadState.Content)?.data
    val failure = ((uiState.conversation as? LoadState.Error) ?: (uiState.messages as? LoadState.Error))?.cause
    when {
        gone -> {
            GoneMessage(padding)
        }

        failure != null -> {
            ScreenMessage(
                icon = Res.drawable.ic_message_circle,
                title = stringResource(Res.string.chat_screens_messages_load_failed_title),
                text = stringResource(loadErrorReason(failure)),
                padding = padding,
            )
        }

        conversation == null || loaded == null -> {
            ScreenLoading(padding)
        }

        loaded.messages.isEmpty() && !uiState.beingSent.isShown -> {
            NoMessagesYet(conversation, people, padding)
        }

        else -> {
            MessageList(
                model =
                    MessageListModel(
                        items = rememberItems(loaded, uiState, timeZone),
                        hasOlder = loaded.hasOlder,
                        loadingOlder = uiState.loadingOlder,
                        saving = uiState.saving,
                        beingSent = uiState.beingSent,
                        maxFileSize = uiState.maxFileSize,
                        offline = uiState.offline,
                    ),
                people = people,
                today = remember(now, timeZone) { now.toLocalDateTime(timeZone).date },
                timeZone = timeZone,
                jump = jump,
                newMessagesSeen = newMessagesSeen,
                actions = actions,
                padding = padding,
            )
        }
    }
}

/** No message yet: "Say hi to Tomek" in a direct message, else who sees the room. */
@Composable
private fun NoMessagesYet(
    conversation: Conversation,
    people: MessagePeople,
    padding: PaddingValues,
) {
    val partner = people.nameOf(directMessagePartner(conversation, people.viewerId).orEmpty())
    val (title, text) =
        when (conversation.kind) {
            ConversationKind.Direct -> {
                stringResource(Res.string.chat_direct_say_hi, partner) to stringResource(Res.string.chat_direct_start, partner)
            }

            ConversationKind.PrivateRoom -> {
                stringResource(Res.string.chat_screens_no_messages_yet) to stringResource(Res.string.chat_room_empty_private)
            }

            else -> {
                stringResource(Res.string.chat_screens_no_messages_yet) to stringResource(Res.string.chat_room_empty_family)
            }
        }
    ScreenMessage(icon = Res.drawable.ic_message_circle, title = title, text = text, padding = padding)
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
