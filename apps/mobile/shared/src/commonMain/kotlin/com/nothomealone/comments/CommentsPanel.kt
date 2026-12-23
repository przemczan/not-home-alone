package com.nothomealone.comments

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextRange
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_comments_delete_body
import com.nothomealone.resources.common_comments_delete_confirm
import com.nothomealone.resources.common_comments_delete_title
import com.nothomealone.resources.common_comments_panel_add
import com.nothomealone.resources.common_comments_panel_copied
import com.nothomealone.resources.common_comments_panel_copy
import com.nothomealone.resources.common_comments_panel_hint
import com.nothomealone.resources.common_comments_panel_none_yet
import com.nothomealone.resources.common_comments_panel_not_loaded
import com.nothomealone.resources.common_comments_panel_write
import com.nothomealone.resources.common_comments_panel_yours
import com.nothomealone.resources.common_comments_title
import com.nothomealone.resources.common_comments_unknown_member
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.states.clockTime
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SaidRow
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.mentions.MentionQuery
import com.nothomealone.ui.mentions.mentionMatches
import com.nothomealone.ui.mentions.mentionRowTag
import com.nothomealone.ui.mentions.mentionedText
import com.nothomealone.ui.theme.memberColor
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock

/** One comment opened from the thread, and whether deleting it is being asked about. */
private data class OpenedComment(
    val comment: Comment,
    val deleting: Boolean = false,
)

/**
 * The comments of the thing called [name], as a panel of a screen's dock over that thing: the thread, oldest first,
 * with the newest in view, and the field to write one, where `@` offers who may be mentioned. A tap on a comment
 * opens its options, and Back returns to the thread; from the thread it calls [onClose]. What a send or a delete ran
 * into shows on [snackbar], and a comment that couldn't be sent is back in the field.
 */
@Composable
fun commentsPanel(
    name: String,
    viewModel: CommentsViewModel,
    snackbar: SnackbarHostState,
    onClose: () -> Unit,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    clock: Clock = Clock.System,
): DockPanel {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val field = rememberCommentField(viewModel, uiState)
    CommentsNotices(viewModel, snackbar)
    var opened by remember { mutableStateOf<OpenedComment?>(null) }
    val copy = rememberCopyComment(snackbar)
    val place = remember { ThreadPlace() }
    val comments = (uiState.comments as? LoadState.Content)?.data.orEmpty()
    val texts = commentTexts(uiState, timeZone, clock)
    // One deleted meanwhile, here or elsewhere, has no options any more.
    val open = opened?.takeIf { it.comment in comments }
    return when {
        open == null -> {
            threadPanel(name, uiState, viewModel, field, texts, place, onOpen = { opened = OpenedComment(it) }, onClose = onClose)
        }

        open.deleting -> {
            questionPanel(
                key = "comment-delete",
                title = stringResource(Res.string.common_comments_delete_title),
                text = stringResource(Res.string.common_comments_delete_body),
                act = stringResource(Res.string.common_comments_delete_confirm),
                onAct = {
                    opened = null
                    viewModel.delete(open.comment)
                },
                onClose = { opened = open.copy(deleting = false) },
            )
        }

        else -> {
            commentOptionsPanel(
                comment = open.comment,
                texts = texts,
                onCopy = { text ->
                    opened = null
                    copy(text)
                },
                onDelete = if (viewModel.mayDelete(open.comment)) ({ opened = open.copy(deleting = true) }) else null,
                onClose = { opened = null },
            )
        }
    }
}

/** How the thread says who wrote a comment, when and what. */
private class CommentTexts(
    val viewerId: String?,
    val members: Map<String, Member>,
    val nameOf: (memberId: String) -> String,
    val timeOf: @Composable (Comment) -> String,
    val zone: TimeZone,
)

@Composable
private fun commentTexts(
    uiState: CommentsUiState,
    timeZone: TimeZone,
    clock: Clock,
): CommentTexts {
    val unknownMember = stringResource(Res.string.common_comments_unknown_member)
    val members = uiState.members.associateBy { it.id }
    val now = clock.now()
    return CommentTexts(
        viewerId = uiState.viewerId,
        members = members,
        nameOf = { members[it]?.displayName ?: unknownMember },
        timeOf = { commentTime(it.createdAt, now, timeZone).resolve() },
        zone = timeZone,
    )
}

@Composable
private fun threadPanel(
    name: String,
    uiState: CommentsUiState,
    viewModel: CommentsViewModel,
    field: TextFieldState,
    texts: CommentTexts,
    place: ThreadPlace,
    onOpen: (Comment) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.common_comments_title)
    val query = mentionQuery(field, uiState)
    val mentionable = query?.let { typed -> uiState.candidates.filter { mentionMatches(it.displayName, typed.text) } }.orEmpty()
    return DockPanel(
        key = "comments",
        title = title,
        onClose = onClose,
        row = {
            if (uiState.comments is LoadState.Error) {
                TryAgainRow(viewModel::refresh)
            } else {
                DockFieldRow(
                    state = field,
                    placeholder = stringResource(Res.string.common_comments_panel_write),
                    sendLabel = stringResource(Res.string.common_comments_panel_add),
                    onSend = viewModel::sendText,
                    singleLine = false,
                )
            }
        },
        scroll = place.scroll,
    ) {
        if (query != null && mentionable.isNotEmpty()) {
            // Just over the keyboard, in the thread's place, which returns once one is picked.
            mentionable.forEach { member -> MentionRow(member) { mention(member, query, field, viewModel) } }
            // Their list is shorter, so the thread has lost its place.
            SideEffect { place.shown = 0 }
            return@DockPanel
        }
        when (val loaded = uiState.comments) {
            LoadState.Loading -> {
                PanelTitle(title, supporting = name)
                LoadingRows(rows = LOADING_ROWS)
            }

            is LoadState.Error -> {
                PanelTitle(stringResource(Res.string.common_comments_panel_not_loaded), supporting = name)
                PanelText(stringResource(loadErrorReason(loaded.cause)))
            }

            is LoadState.Content -> {
                val comments = loaded.data
                val count = if (comments.isEmpty()) stringResource(Res.string.common_comments_panel_none_yet) else "${comments.size}"
                PanelTitle(title, supporting = "$name · $count")
                if (loaded.staleError != null) PanelText(couldNotLoadStatus(asOf = clockTime(loaded.loadedAt, texts.zone)).text)
                if (comments.isEmpty()) PanelText(stringResource(Res.string.common_comments_panel_hint))
                Thread(comments, texts, place, onOpen)
            }
        }
    }
}

/**
 * Where the thread is scrolled, kept while a comment's options are open over it, and how many comments it has [shown]
 * so far: only when there are more does it scroll to the newest.
 */
private class ThreadPlace {
    val scroll = ScrollState(0)
    var shown = 0
}

@Composable
private fun Thread(
    comments: List<Comment>,
    texts: CommentTexts,
    place: ThreadPlace,
    onOpen: (Comment) -> Unit,
) {
    val newest = remember { BringIntoViewRequester() }
    LaunchedEffect(comments.size) {
        if (comments.size > place.shown) newest.bringIntoView()
        place.shown = comments.size
    }
    comments.forEachIndexed { index, comment ->
        val author = texts.members[comment.authorId]
        SaidRow(
            name = texts.nameOf(comment.authorId),
            color = memberColor(author?.colour),
            time = texts.timeOf(comment),
            text = mentionedText(comment.body, texts.viewerId, texts.nameOf),
            photoUrl = author?.avatarUrl,
            continues = comments.getOrNull(index - 1)?.authorId == comment.authorId,
            onClick = { onOpen(comment) },
            modifier =
                Modifier
                    .testTag(commentRowTag(comment.id))
                    .then(if (index == comments.lastIndex) Modifier.bringIntoViewRequester(newest) else Modifier),
        )
    }
}

/** What can be done with [comment]: anyone may copy it, and [onDelete] is null for who may not delete it. It can't be edited. */
@Composable
private fun commentOptionsPanel(
    comment: Comment,
    texts: CommentTexts,
    onCopy: (String) -> Unit,
    onDelete: (() -> Unit)?,
    onClose: () -> Unit,
): DockPanel {
    val title =
        if (comment.authorId == texts.viewerId) stringResource(Res.string.common_comments_panel_yours) else texts.nameOf(comment.authorId)
    val text = mentionedText(comment.body, texts.viewerId, texts.nameOf).text
    return DockPanel(
        key = "comment-options",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.common_comments_panel_copy),
                icon = Res.drawable.ic_copy,
                onClick = { onCopy(text) },
            )
        },
    ) {
        PanelTitle(title, supporting = texts.timeOf(comment))
        PanelText(text)
        if (onDelete != null) {
            OptionRow(
                text = stringResource(Res.string.common_comments_delete_confirm),
                icon = Res.drawable.ic_trash_2,
                onClick = onDelete,
                destructive = true,
                modifier = Modifier.testTag("comment-delete"),
            )
        }
    }
}

/** Puts a comment's text on the clipboard, saying so on [snackbar] after its options closed. */
@Composable
private fun rememberCopyComment(snackbar: SnackbarHostState): (String) -> Unit {
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    return { text ->
        scope.launch {
            clipboard.setClipEntry(plainTextClipEntry(text))
            // Android 13 and later confirm a copy themselves.
            if (!systemConfirmsCopy) snackbar.show(getString(Res.string.common_comments_panel_copied))
        }
    }
}

/** The dock's field over [viewModel]'s draft, which keeps the mentions in it. */
@Composable
private fun rememberCommentField(
    viewModel: CommentsViewModel,
    uiState: CommentsUiState,
): TextFieldState {
    val field = remember(viewModel) { TextFieldState(viewModel.draft.text) }
    LaunchedEffect(viewModel, field) {
        snapshotFlow { field.text.toString() }.collect { text ->
            val kept = viewModel.onTextChange(text).text
            // A deletion into a mention took the whole of it: the cursor goes where it was.
            if (kept != text) field.show(kept, cursor = kept.commonPrefixWith(text).length)
        }
    }
    val blank = field.text.isBlank()
    LaunchedEffect(viewModel, field, uiState.returned, blank) {
        if (uiState.returned == null || !blank) return@LaunchedEffect
        // The view model hears of the emptied field just after it is.
        viewModel.onTextChange(field.text.toString())
        val draft = viewModel.takeReturned()
        field.show(draft.text, cursor = draft.text.length)
    }
    return field
}

private fun TextFieldState.show(
    text: String,
    cursor: Int,
) = edit {
    replace(0, length, text)
    selection = TextRange(cursor)
}

/** The `@` being typed in [field], or null. */
private fun mentionQuery(
    field: TextFieldState,
    uiState: CommentsUiState,
): MentionQuery? =
    // The view model hears of the text just after the field does.
    if (field.selection.collapsed && uiState.value.text == field.text.toString()) {
        uiState.value.mentionQueryAt(field.selection.start)
    } else {
        null
    }

private fun mention(
    member: Member,
    query: MentionQuery,
    field: TextFieldState,
    viewModel: CommentsViewModel,
) {
    val (value, cursor) = viewModel.draft.withMention(query, member.id, member.displayName)
    viewModel.onValueChange(value)
    field.show(value.text, cursor)
}

@Composable
private fun MentionRow(
    member: Member,
    onPick: () -> Unit,
) = ScreenRow(
    title = member.displayName,
    lead = {
        Avatar(
            name = member.displayName,
            color = memberColor(member.colour),
            photoUrl = member.avatarUrl,
            modifier = Modifier.clearAndSetSemantics {},
        )
    },
    onClick = onPick,
    modifier = Modifier.testTag(mentionRowTag(member.id)),
)

private const val LOADING_ROWS = 3
