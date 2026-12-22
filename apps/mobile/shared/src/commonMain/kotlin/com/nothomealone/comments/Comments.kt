package com.nothomealone.comments

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_comments_cancel
import com.nothomealone.resources.common_comments_delete
import com.nothomealone.resources.common_comments_delete_body
import com.nothomealone.resources.common_comments_delete_confirm
import com.nothomealone.resources.common_comments_delete_title
import com.nothomealone.resources.common_comments_empty
import com.nothomealone.resources.common_comments_errors_delete_failed
import com.nothomealone.resources.common_comments_errors_forbidden
import com.nothomealone.resources.common_comments_errors_invalid
import com.nothomealone.resources.common_comments_errors_send_failed
import com.nothomealone.resources.common_comments_errors_unknown_mention
import com.nothomealone.resources.common_comments_input_label
import com.nothomealone.resources.common_comments_load_failed
import com.nothomealone.resources.common_comments_placeholder
import com.nothomealone.resources.common_comments_send
import com.nothomealone.resources.common_comments_title
import com.nothomealone.resources.common_comments_unknown_member
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.mobile_dates_day_month
import com.nothomealone.resources.mobile_dates_with_time
import com.nothomealone.shell.memberColor
import com.nothomealone.states.ScreenState
import com.nothomealone.states.clockTime
import com.nothomealone.text.ResourceText
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.text.shortMonthName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Menu
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.MentionInput
import com.nothomealone.ui.mentions.mentionedText
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock
import kotlin.time.Instant

/** The test tag of the row of the comment [commentId] in [CommentsThread]. */
fun commentRowTag(commentId: String): String = "comment-$commentId"

/**
 * One thing's comments, pushed full screen (design 9.6): "Comments" over [title], the thing's name, in the
 * top bar, the [CommentsThread], and the [CommentComposer] pinned at the bottom, above the keyboard. Tasks,
 * and later the calendar, push it with a [CommentsViewModel] over their own [CommentsSource].
 */
@Composable
fun CommentsScreen(
    title: String,
    viewModel: CommentsViewModel,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    clock: Clock = Clock.System,
) {
    val snackbar = rememberSnackbarHostState()
    CommentsNotices(viewModel = viewModel, snackbar = snackbar)
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.common_comments_title),
            subtitle = title,
            navigation = { TopBarBackButton(onClick = onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            CommentsThread(viewModel = viewModel, modifier = Modifier.fillMaxSize(), timeZone = timeZone, clock = clock)
            // The composer below keeps clear of the navigation bar.
            SnackbarHost(
                state = snackbar,
                modifier = Modifier.align(Alignment.BottomCenter).consumeWindowInsets(WindowInsets.navigationBars),
            )
        }
        CommentComposer(
            viewModel = viewModel,
            modifier = Modifier.windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars).only(WindowInsetsSides.Bottom)),
        )
    }
}

/**
 * The comments, oldest first as the server gives them, each a [CommentRow], with the delete dialog
 * (design 11.12) a long-press's "Delete comment" opens; "No comments yet." while there are none. It keeps the
 * newest in view as comments come.
 */
@Composable
fun CommentsThread(
    viewModel: CommentsViewModel,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    clock: Clock = Clock.System,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val unknownMember = stringResource(Res.string.common_comments_unknown_member)
    val members = uiState.members.associateBy { it.id }
    val nameOf = { memberId: String -> members[memberId]?.displayName ?: unknownMember }
    ScreenState(
        state = uiState.comments,
        errorTitle = stringResource(Res.string.common_comments_load_failed),
        onRetry = viewModel::refresh,
        skeleton = { CommentsSkeleton() },
        modifier = modifier,
        isEmpty = { it.isEmpty() },
        empty = {
            Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                EmptyState(
                    icon = Res.drawable.ic_message_circle,
                    title = stringResource(Res.string.common_comments_empty),
                    text = "",
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        timeZone = timeZone,
    ) { comments ->
        val listState = rememberLazyListState()
        LaunchedEffect(comments.size) { listState.scrollToItem(comments.lastIndex) }
        val now = clock.now()
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(vertical = NhaSpacing.space2),
        ) {
            items(comments, key = { it.id }) { comment ->
                CommentRow(
                    comment = comment,
                    author = members[comment.authorId],
                    viewerId = uiState.viewerId,
                    time = commentTime(comment.createdAt, now, timeZone).resolve(),
                    nameOf = nameOf,
                    onDelete = if (viewModel.mayDelete(comment)) ({ viewModel.askDelete(comment) }) else null,
                )
            }
        }
    }
    Dialog(
        visible = uiState.confirmingDelete != null,
        title = stringResource(Res.string.common_comments_delete_title),
        text = stringResource(Res.string.common_comments_delete_body),
        confirm = DialogAction(stringResource(Res.string.common_comments_delete_confirm), viewModel::confirmDelete),
        dismiss = DialogAction(stringResource(Res.string.common_comments_cancel), viewModel::cancelDelete),
        destructive = true,
    )
}

/**
 * One comment: the author's avatar, their name and [time], then the text with each mention by name, the
 * viewer's own in bold ([mentionedText]). Given [onDelete], a long-press opens "Delete comment"; comments
 * can't be edited, so that is all it offers.
 */
@Composable
fun CommentRow(
    comment: Comment,
    author: Member?,
    viewerId: String?,
    time: String,
    nameOf: (memberId: String) -> String,
    onDelete: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val name = nameOf(comment.authorId)
    val deleteLabel = stringResource(Res.string.common_comments_delete)
    var menuOpen by remember { mutableStateOf(false) }
    Menu(
        expanded = menuOpen,
        onExpandedChange = { menuOpen = it },
        modifier = modifier.fillMaxWidth(),
        anchor = {
            Row(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .then(
                            if (onDelete == null) {
                                Modifier
                            } else {
                                Modifier.pointerInput(onDelete) { detectTapGestures(onLongPress = { menuOpen = true }) }
                            },
                        ).semantics(mergeDescendants = true) {
                            if (onDelete != null) {
                                onLongClick(label = deleteLabel) {
                                    menuOpen = true
                                    true
                                }
                            }
                        }.testTag(commentRowTag(comment.id))
                        .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            ) {
                // The name follows; the avatar adds nothing for a screen reader.
                Box(modifier = Modifier.padding(top = NhaSpacing.space0Point5).clearAndSetSemantics {}) {
                    Avatar(name = name, color = memberColor(author?.colour), size = AvatarSize.Sm, photoUrl = author?.avatarUrl)
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Text(
                            text = name,
                            style = NhaTheme.typography.label,
                            color = colors.foreground,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false).alignByBaseline(),
                        )
                        Text(
                            text = time,
                            style = NhaTheme.typography.bodySm,
                            color = colors.subtleForeground,
                            maxLines = 1,
                            modifier = Modifier.alignByBaseline(),
                        )
                    }
                    Text(text = mentionedText(comment.body, viewerId, nameOf), style = NhaTheme.typography.body, color = colors.foreground)
                }
            }
        },
    ) {
        MenuItem(
            text = deleteLabel,
            onClick = { onDelete?.invoke() },
            icon = Res.drawable.ic_trash_2,
            destructive = true,
        )
    }
}

/**
 * The box a comment is written in: the [MentionInput], whose `@` offers [CommentsUiState.candidates], and
 * Send, which can't be tapped while the box is empty or a comment is on its way.
 */
@Composable
fun CommentComposer(
    viewModel: CommentsViewModel,
    modifier: Modifier = Modifier,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val colors = NhaTheme.colors
    val border = colors.border
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .background(colors.card)
                .drawBehind { drawLine(border, Offset.Zero, Offset(size.width, 0f), NhaBorderWidth.borderWidth.toPx()) }
                .padding(start = NhaSpacing.space2, end = NhaSpacing.space1, top = NhaSpacing.space2, bottom = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.Bottom,
    ) {
        MentionInput(
            value = uiState.value,
            onValueChange = viewModel::onValueChange,
            candidates = uiState.candidates,
            placeholder = stringResource(Res.string.common_comments_placeholder),
            contentDescription = stringResource(Res.string.common_comments_input_label),
            modifier = Modifier.weight(1f),
        )
        IconButton(
            icon = Res.drawable.ic_send,
            contentDescription = stringResource(Res.string.common_comments_send),
            onClick = viewModel::send,
            enabled = uiState.canSend,
            filled = true,
        )
    }
}

/** Shows each of [viewModel]'s notices on [snackbar], in the web's words. */
@Composable
fun CommentsNotices(
    viewModel: CommentsViewModel,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            val text =
                when (notice) {
                    CommentsNotice.Invalid -> getString(Res.string.common_comments_errors_invalid, COMMENT_BODY_MAX_LENGTH.toString())
                    CommentsNotice.UnknownMention -> getString(Res.string.common_comments_errors_unknown_mention)
                    CommentsNotice.SendFailed -> getString(Res.string.common_comments_errors_send_failed)
                    CommentsNotice.Forbidden -> getString(Res.string.common_comments_errors_forbidden)
                    CommentsNotice.DeleteFailed -> getString(Res.string.common_comments_errors_delete_failed)
                    CommentsNotice.Unreachable -> getString(Res.string.common_server_unreachable)
                }
            snackbar.show(text)
        }
    }
}

/**
 * When a comment was written, as short as it reads, as the web's: the time alone today, the day and time this
 * year, the whole date and time before.
 */
internal fun commentTime(
    at: Instant,
    now: Instant,
    timeZone: TimeZone,
): ResourceText {
    val date = at.toLocalDateTime(timeZone).date
    val today = now.toLocalDateTime(timeZone).date
    val time = ResourceText.Plain(clockTime(at, timeZone))
    if (date == today) return time
    val day =
        if (date.year == today.year) {
            ResourceText.Single(
                Res.string.mobile_dates_day_month,
                listOf(ResourceText.Plain(date.day.toString()), ResourceText.Single(shortMonthName(date.month))),
            )
        } else {
            dateText(date)
        }
    return ResourceText.Single(Res.string.mobile_dates_with_time, listOf(day, time))
}

/** Three comments' shapes, while they first load (design 11.1). */
@Composable
private fun CommentsSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            repeat(SKELETON_COMMENTS) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
                    SkeletonCircle(size = AvatarSize.Sm.diameter)
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Skeleton(modifier = Modifier.fillMaxWidth(NAME_WIDTH).height(NhaSpacing.space3))
                        Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space3))
                    }
                }
            }
        }
    }
}

private const val SKELETON_COMMENTS = 3
private const val NAME_WIDTH = 0.4f
