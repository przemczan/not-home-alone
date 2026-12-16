package com.nothomealone.chat.ui.share

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.intl.Locale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import com.composeunstyled.Text
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.chat.data.conversationRowsOf
import com.nothomealone.chat.ui.ChatNotices
import com.nothomealone.chat.ui.ConversationIcon
import com.nothomealone.chat.ui.components.fileKindIcon
import com.nothomealone.chat.ui.conversationTitle
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_composer_send
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_list_load_failed
import com.nothomealone.resources.chat_list_loading
import com.nothomealone.resources.chat_share_add_message
import com.nothomealone.resources.chat_share_close
import com.nothomealone.resources.chat_share_file
import com.nothomealone.resources.chat_share_photo
import com.nothomealone.resources.chat_share_send_to
import com.nothomealone.resources.chat_share_summary
import com.nothomealone.resources.chat_share_text
import com.nothomealone.resources.chat_share_title
import com.nothomealone.resources.chat_share_unavailable
import com.nothomealone.resources.chat_share_video
import com.nothomealone.resources.chat_unknown_member
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_files
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.ic_x
import com.nothomealone.settings.RadioMark
import com.nothomealone.settings.SettingsSectionHeader
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Design 7.8, over whatever the shell showed when another app shared something: [SendToContent] wired to
 * [viewModel]. Once sent, Send to goes and the conversation opens at the Chat tab, the files in its tray
 * until they are uploaded. Close and the system back drop the share, and the activity goes back to the
 * app that shared.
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
                onSelect = viewModel::onSelect,
                onSend = viewModel::onSend,
            ),
    )
}

/** What Send to's controls do: [SendToScreen] wires them; tests pass only those they follow. */
internal class SendToActions(
    val onClose: () -> Unit = {},
    /** "Try again" on the conversations. */
    val onRefresh: suspend () -> Unit = {},
    val onSelect: (conversationId: String) -> Unit = {},
    /** Send, with the message as typed. */
    val onSend: (message: String) -> Unit = {},
)

/**
 * Send to as drawn from [uiState] (design 7.8): "Share" with Close; what is coming, one file by its name,
 * kind and size, several by their count, or the text; the conversations to choose one from; and the
 * message, which starts as the shared text, with Send. With chat off or view only, it says there is nowhere
 * to send it.
 */
@Composable
internal fun SendToContent(
    uiState: SendToUiState,
    actions: SendToActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.chat_share_title),
            navigation = {
                IconButton(
                    icon = Res.drawable.ic_x,
                    contentDescription = stringResource(Res.string.chat_share_close),
                    onClick = actions.onClose,
                )
            },
        )
        uiState.items?.let { SharedSummary(items = it) }
        SettingsSectionHeader(title = stringResource(Res.string.chat_share_send_to), top = NhaSpacing.space1)
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when (uiState.access) {
                ChatAccess.Checking -> ConversationsSkeleton()
                ChatAccess.Unavailable -> Unavailable()
                ChatAccess.Allowed -> Conversations(uiState = uiState, actions = actions)
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
        val items = uiState.items
        if (uiState.access == ChatAccess.Allowed && items != null) {
            // A new share starts from its own text.
            val message = remember(items) { TextFieldState(items.text.orEmpty()) }
            MessageBar(message = message, canSend = uiState.canSend(message.text.toString()), onSend = actions.onSend)
        } else {
            Box(modifier = Modifier.windowInsetsPadding(WindowInsets.navigationBars.only(WindowInsetsSides.Bottom)))
        }
    }
}

@Composable
private fun Conversations(
    uiState: SendToUiState,
    actions: SendToActions,
) {
    ScreenState(
        state = uiState.conversations,
        errorTitle = stringResource(Res.string.chat_list_load_failed),
        onRetry = actions.onRefresh,
        skeleton = { ConversationsSkeleton() },
        isEmpty = { it.isEmpty() },
        empty = { Unavailable() },
    ) { conversations ->
        ConversationChoices(
            rows = rememberRows(conversations, uiState),
            selected = uiState.selected,
            onSelect = actions.onSelect,
        )
    }
}

@Composable
private fun rememberRows(
    conversations: List<Conversation>,
    uiState: SendToUiState,
): List<ConversationRow> {
    val unknownName = stringResource(Res.string.chat_unknown_member)
    return remember(conversations, uiState.members, uiState.viewerId, unknownName) {
        conversationRowsOf(conversations, uiState.members, uiState.viewerId, unknownName)
    }
}

/**
 * The conversations on the surface (`.rows.inset`), each a radio button with its icon, its name and the
 * radio at its end, the chosen one shaded; a screen reader hears one radio group.
 */
@Composable
private fun ConversationChoices(
    rows: List<ConversationRow>,
    selected: String?,
    onSelect: (String) -> Unit,
) {
    LazyColumn(modifier = Modifier.fillMaxSize().selectableGroup()) {
        item(key = "start") { Hairline() }
        itemsIndexed(rows, key = { _, row -> row.conversation.id }) { index, row ->
            Column(modifier = Modifier.background(NhaTheme.colors.card)) {
                if (index > 0) InsetDivider()
                ConversationChoice(
                    row = row,
                    selected = row.conversation.id == selected,
                    onSelect = { onSelect(row.conversation.id) },
                )
            }
        }
        item(key = "end") { Hairline() }
    }
}

@Composable
private fun ConversationChoice(
    row: ConversationRow,
    selected: Boolean,
    onSelect: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .selectable(
                    selected = selected,
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.RadioButton,
                    onClick = onSelect,
                ).background(
                    when {
                        pressed -> colors.accentPressed
                        selected -> colors.rowSelected
                        else -> colors.card
                    },
                ).padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ConversationIcon(kind = row.conversation.kind, partner = row.partner)
        Text(
            text = conversationTitle(row),
            style = NhaTheme.typography.body,
            fontWeight = NhaFontWeight.weightMedium,
            color = colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        RadioMark(selected = selected)
    }
}

/** What is coming, in a card (design 7.8): its preview, then its name or count over its kind and size. */
@Composable
private fun SharedSummary(items: SharedItems) {
    val language = Locale.current.language
    val single = items.files.singleOrNull()
    val title: String
    val detail: String?
    when {
        single != null -> {
            title = single.description.name
            val kind = stringResource(kindLabel(single.description.mediaType))
            val size = single.description.size
            detail = if (size >= 0) stringResource(Res.string.chat_share_summary, kind, formatBytes(size, language)) else kind
        }

        items.files.isNotEmpty() -> {
            title = pluralStringResource(Res.plurals.chat_files_count, items.files.size, items.files.size)
            val sizes = items.files.map { it.description.size }
            detail = if (sizes.all { it >= 0 }) formatBytes(sizes.sum(), language) else null
        }

        else -> {
            title = stringResource(Res.string.chat_share_text)
            // One line of it: the message below holds it whole.
            detail =
                items.text
                    ?.lineSequence()
                    ?.firstOrNull { it.isNotBlank() }
                    ?.trim()
        }
    }
    Card(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space3),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Preview(items)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = NhaTheme.typography.body,
                    fontWeight = NhaFontWeight.weightMedium,
                    color = NhaTheme.colors.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                detail?.let {
                    Text(
                        text = it,
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/**
 * The share's preview (`.attach-img`): the kind's icon on the neutral tint, under the first file's picture
 * when it is an image that loads; several files have the files icon, and text its own.
 */
@Composable
private fun Preview(items: SharedItems) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    val first = items.files.firstOrNull()
    val icon: DrawableResource =
        when {
            items.files.size > 1 -> Res.drawable.ic_files
            first != null -> fileKindIcon(first.description.mediaType)
            else -> Res.drawable.ic_file_text
        }
    Box(
        modifier =
            Modifier
                .size(width = PREVIEW_WIDTH, height = PREVIEW_HEIGHT)
                .clip(shape)
                .background(colors.neutralSubtle)
                .border(NhaBorderWidth.borderWidth, colors.neutralBorder, shape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space6, tint = colors.mutedForeground)
        if (first != null &&
            first.description.mediaType
                .lowercase()
                .startsWith("image/")
        ) {
            val painter = rememberAsyncImagePainter(model = first.file.uri, contentScale = ContentScale.Crop)
            val state by painter.state.collectAsState()
            if (state is AsyncImagePainter.State.Success) {
                Image(painter = painter, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
        }
    }
}

/** "Photo", "Video" or "File", by the media type. */
private fun kindLabel(mediaType: String) =
    when {
        mediaType.lowercase().startsWith("image/") -> Res.string.chat_share_photo
        mediaType.lowercase().startsWith("video/") -> Res.string.chat_share_video
        else -> Res.string.chat_share_file
    }

/**
 * The message and Send at the bottom (`.composer`), over the keyboard: the field grows with its lines up to
 * a few, and Send is on once a conversation is chosen.
 */
@Composable
private fun MessageBar(
    message: TextFieldState,
    canSend: Boolean,
    onSend: (String) -> Unit,
) {
    val colors = NhaTheme.colors
    val border = colors.border
    val label = stringResource(Res.string.chat_share_add_message)
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(colors.card)
                .drawBehind { drawLine(border, Offset.Zero, Offset(size.width, 0f), NhaBorderWidth.borderWidth.toPx()) }
                .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars).only(WindowInsetsSides.Bottom))
                .padding(start = NhaSpacing.space3, end = NhaSpacing.space2, top = NhaSpacing.space2, bottom = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Input(
            state = message,
            placeholder = label,
            contentDescription = label,
            singleLine = false,
            modifier = Modifier.weight(1f).heightIn(max = MESSAGE_MAX_HEIGHT),
        )
        Button(
            text = stringResource(Res.string.chat_composer_send),
            onClick = { onSend(message.text.toString()) },
            enabled = canSend,
            leadingIcon = Res.drawable.ic_send,
        )
    }
}

/** Chat is off for the member, or view only: nowhere to send. */
@Composable
private fun Unavailable() {
    Text(
        text = stringResource(Res.string.chat_share_unavailable),
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
    )
}

/** Rows shaped like the conversations', while chat's permission or the conversations load (design 11.1). */
@Composable
private fun ConversationsSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.chat_list_loading)) {
        Column(modifier = Modifier.fillMaxWidth()) {
            repeat(SKELETON_ROWS) {
                Row(
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = NhaSpacing.space14)
                            .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Skeleton(modifier = Modifier.size(NhaSpacing.space10), shape = CircleShape)
                    Skeleton(modifier = Modifier.weight(1f).height(NhaSpacing.space4))
                    Skeleton(modifier = Modifier.size(NhaSpacing.space6), shape = CircleShape)
                }
            }
        }
    }
}

/** The surface's edge above the first row and under the last. */
@Composable
private fun Hairline() {
    Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(NhaTheme.colors.border))
}

/** A hairline from where the rows' text starts: the row's padding, the 40 dp icon and the gap after it. */
@Composable
private fun InsetDivider() {
    Box(
        modifier =
            Modifier
                .padding(start = NhaSpacing.space18)
                .fillMaxWidth()
                .height(NhaBorderWidth.borderWidth)
                .background(NhaTheme.colors.borderSubtle),
    )
}

/** The design's 72 × 54 preview. */
private val PREVIEW_WIDTH = NhaSpacing.space18
private val PREVIEW_HEIGHT = 54.dp

/** About four lines of the message; more scrolls inside the field. */
private val MESSAGE_MAX_HEIGHT = 120.dp

private const val SKELETON_ROWS = 4
