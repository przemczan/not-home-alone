package com.nothomealone.notes.ui.history

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.data.NoteVersion
import com.nothomealone.notes.data.NoteVersionItem
import com.nothomealone.notes.data.NoteVersionSummary
import com.nothomealone.notes.data.isNoteNotFound
import com.nothomealone.notes.ui.editor.MarkdownView
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.resources.notes_checklist_label
import com.nothomealone.resources.notes_history_cancel
import com.nothomealone.resources.notes_history_is_current
import com.nothomealone.resources.notes_history_not_found
import com.nothomealone.resources.notes_history_restore
import com.nothomealone.resources.notes_history_restore_body
import com.nothomealone.resources.notes_history_restore_confirm
import com.nothomealone.resources.notes_history_restore_title
import com.nothomealone.resources.notes_history_version
import com.nothomealone.resources.notes_history_version_load_failed
import com.nothomealone.resources.notes_untitled
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.loadErrorReason
import com.nothomealone.states.offlineDisabled
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.Flow
import org.jetbrains.compose.resources.stringResource

/**
 * One version, read-only, in a bottom sheet (design 8.5): "Version n" and who saved it when ([savedLine]),
 * then its title, text and checklist as they were, loaded through [version]. A version dropped from the
 * history since says so. "Restore this version" shows when [mayRestore] (the note's owner while it is
 * private, edit once shared, never on the current version) and asks in a dialog first; offline, [guard]
 * says why instead. Back and the close button close the sheet; [summary] stays drawn while it slides away.
 */
@Composable
internal fun NoteVersionSheet(
    state: BottomSheetState,
    summary: NoteVersionSummary?,
    version: (String) -> Flow<LoadState<NoteVersion>>,
    savedLine: @Composable (NoteVersionSummary) -> String,
    current: Boolean,
    mayRestore: Boolean,
    restoring: Boolean,
    guard: OfflineGuard,
    onRestore: (String) -> Unit,
) {
    var confirming by remember { mutableStateOf(false) }
    // Bumped by "Try again": collecting the version again loads it again after an error.
    var attempt by remember(summary?.id) { mutableIntStateOf(0) }
    val versionState: LoadState<NoteVersion> =
        if (summary == null) {
            LoadState.Loading
        } else {
            val flow = remember(summary.id, attempt) { version(summary.id) }
            flow.collectAsState(LoadState.Loading).value
        }
    val offline by guard.isOffline.collectAsState()
    val canRestore = mayRestore && versionState is LoadState.Content
    BottomSheet(
        state = state,
        onDismiss = { confirming = false },
        title = summary?.let { stringResource(Res.string.notes_history_version, it.number.toString()) },
        footer =
            if (canRestore) {
                {
                    Button(
                        text = stringResource(Res.string.notes_history_restore),
                        onClick = { guard.guard { confirming = true } },
                        leadingIcon = Res.drawable.ic_history,
                        loading = restoring,
                        enabled = !restoring,
                        modifier = Modifier.fillMaxWidth().testTag("note-version-restore").offlineDisabled(offline),
                    )
                }
            } else {
                null
            },
        modifier = Modifier.testTag("note-version-sheet"),
    ) {
        if (summary != null) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            ) {
                Text(text = savedLine(summary), style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
                VersionState(state = versionState, onRetry = { attempt++ })
                if (versionState is LoadState.Content) {
                    VersionHint(current = current, mayRestore = canRestore)
                }
            }
        }
    }
    RestoreDialog(
        visible = confirming && summary != null,
        onConfirm = {
            confirming = false
            summary?.let { opened -> guard.guard { onRestore(opened.id) } }
        },
        onDismiss = { confirming = false },
    )
}

/** The version while it loads, once loaded, or why it can't show: dropped from the history, or not loaded. */
@Composable
private fun VersionState(
    state: LoadState<NoteVersion>,
    onRetry: () -> Unit,
) {
    when (state) {
        LoadState.Loading -> {
            VersionSkeleton()
        }

        is LoadState.Error -> {
            if (isNoteNotFound(state.cause)) {
                Text(
                    text = stringResource(Res.string.notes_history_not_found),
                    style = NhaTheme.typography.body,
                    color = NhaTheme.colors.mutedForeground,
                    modifier = Modifier.testTag("note-version-not-found"),
                )
            } else {
                EmptyState(
                    icon = Res.drawable.ic_cloud_off,
                    title = stringResource(Res.string.notes_history_version_load_failed),
                    text = stringResource(loadErrorReason(state.cause)),
                    modifier = Modifier.fillMaxWidth(),
                    action = {
                        Button(
                            text = stringResource(Res.string.mobile_states_try_again),
                            onClick = onRetry,
                            leadingIcon = Res.drawable.ic_rotate_cw,
                        )
                    },
                )
            }
        }

        is LoadState.Content -> {
            VersionBody(state.data)
        }
    }
}

/** The version as it was, on a sunken inset: its title, its text as the note shows Markdown, and its checklist. */
@Composable
private fun VersionBody(version: NoteVersion) {
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(NhaTheme.colors.muted, RoundedCornerShape(NhaRadius.md))
                .padding(NhaSpacing.space4)
                .testTag("note-version-body"),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Text(
            text = version.summary.title.ifBlank { stringResource(Res.string.notes_untitled) },
            style = NhaTheme.typography.sectionTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
        if (version.text.isNotBlank()) MarkdownView(markdown = version.text, modifier = Modifier.fillMaxWidth())
        if (version.checklistItems.isNotEmpty()) VersionChecklist(version.checklistItems)
    }
}

/** The version's checklist, read-only: each item at its indent, a ticked one with its box ticked and struck through. */
@Composable
private fun VersionChecklist(items: List<NoteVersionItem>) {
    Column(modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space2)) {
        Text(
            text = stringResource(Res.string.notes_checklist_label),
            style = NhaTheme.typography.overline,
            color = NhaTheme.colors.subtleForeground,
            modifier = Modifier.semantics { heading() },
        )
        items.forEachIndexed { index, item -> VersionChecklistItem(item, Modifier.testTag("note-version-item-$index")) }
    }
}

@Composable
private fun VersionChecklistItem(
    item: NoteVersionItem,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth().heightIn(min = NhaSpacing.space10).padding(start = ItemIndent * item.indent),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Checkbox(checked = item.ticked, onCheckedChange = {}, label = item.text, enabled = false, showLabel = false)
        Text(
            text = item.text,
            style = NhaTheme.typography.body,
            color = if (item.ticked) NhaTheme.colors.subtleForeground else NhaTheme.colors.foreground,
            textDecoration = if (item.ticked) TextDecoration.LineThrough else null,
            modifier = Modifier.weight(1f),
        )
    }
}

/** Under the version: what restoring it does, or that it is the note as it is now. */
@Composable
private fun VersionHint(
    current: Boolean,
    mayRestore: Boolean,
) {
    val hint =
        when {
            current -> Res.string.notes_history_is_current
            mayRestore -> Res.string.notes_history_restore_body
            else -> return
        }
    Text(text = stringResource(hint), style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
}

/** "Restore this version?": the current one stays in the history; unsaved changes are lost. */
@Composable
private fun RestoreDialog(
    visible: Boolean,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(
        visible = visible,
        title = stringResource(Res.string.notes_history_restore_title),
        text = stringResource(Res.string.notes_history_restore_body),
        confirm = DialogAction(stringResource(Res.string.notes_history_restore_confirm), onConfirm),
        dismiss = DialogAction(stringResource(Res.string.notes_history_cancel), onDismiss),
    )
}

/** A headline and lines of text, while the version loads. */
@Composable
private fun VersionSkeleton() {
    SkeletonGroup {
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
            Skeleton(modifier = Modifier.fillMaxWidth(HEADLINE_WIDTH).height(NhaSpacing.space5))
            repeat(SKELETON_LINES) { Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space3)) }
        }
    }
}

/** One level of a checklist item's indent: the box and the gap after it. */
private val ItemIndent = NhaSpacing.space6 + NhaSpacing.space2

private const val SKELETON_LINES = 3
private const val HEADLINE_WIDTH = 0.6f
