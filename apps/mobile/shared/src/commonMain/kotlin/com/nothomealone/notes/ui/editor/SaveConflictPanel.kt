package com.nothomealone.notes.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.ui.NoteDraft
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_conflict_discard_mine
import com.nothomealone.resources.notes_conflict_save_mine
import com.nothomealone.resources.notes_mobile_conflict_keep_both
import com.nothomealone.resources.notes_mobile_conflict_not_saved
import com.nothomealone.resources.notes_mobile_conflict_text
import com.nothomealone.resources.notes_mobile_conflict_theirs
import com.nothomealone.resources.notes_mobile_conflict_title
import com.nothomealone.resources.notes_mobile_conflict_yours
import com.nothomealone.resources.notes_untitled
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * A save refused because [savedByName] saved the note since the member's edit started: what differs between [theirs],
 * saved at [savedAt], and [mine], and the three ways out. Nothing else closes it, as every way out leaves no draft that
 * would only clash again.
 */
@Composable
internal fun saveConflictPanel(
    theirs: Note,
    mine: NoteDraft,
    savedByName: String,
    savedAt: String,
    busy: Boolean,
    onKeepBoth: () -> Unit,
    onSaveMine: () -> Unit,
    onDiscardMine: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.notes_mobile_conflict_title, savedByName)
    return DockPanel(
        key = "note-conflict",
        title = title,
        onClose = {},
        locked = true,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.notes_mobile_conflict_keep_both),
                onClick = onKeepBoth,
                busy = busy,
                hasCross = false,
                choices =
                    listOf(
                        DockChoice(stringResource(Res.string.notes_conflict_save_mine), onSaveMine),
                        DockChoice(stringResource(Res.string.notes_conflict_discard_mine), onDiscardMine),
                    ),
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.notes_mobile_conflict_text))
        val titlesDiffer = theirs.title.trim() != mine.title.trim()
        PanelLabel(stringResource(Res.string.notes_mobile_conflict_theirs, savedByName), value = savedAt)
        VersionText(theirs.title.takeIf { titlesDiffer }, theirs.text, other = mine.text, Modifier.testTag("conflict-theirs"))
        PanelLabel(
            stringResource(Res.string.notes_mobile_conflict_yours),
            value = stringResource(Res.string.notes_mobile_conflict_not_saved),
        )
        VersionText(mine.title.takeIf { titlesDiffer }, mine.text, other = theirs.text, Modifier.testTag("conflict-mine"))
    }
}

/** Where a version differs from the [other], on a grey field: its [title] when that does, and its lines that do. */
@Composable
private fun VersionText(
    title: String?,
    text: String,
    other: String,
    modifier: Modifier,
) {
    Column(
        modifier =
            modifier
                .padding(horizontal = DesignLook.sidePadding)
                .fillMaxWidth()
                .background(DesignLook.fill, RoundedCornerShape(NhaRadius.lg))
                .padding(horizontal = NhaSpacing.space4Point5, vertical = NhaSpacing.space3),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        if (title != null) {
            Text(
                text = title.ifBlank { stringResource(Res.string.notes_untitled) },
                style = NhaTheme.typography.cardTitle,
                color = NhaTheme.colors.foreground,
            )
        }
        if (title == null || text != other) MarkdownView(markdown = changedLines(text, other), comparedWith = other)
    }
}
