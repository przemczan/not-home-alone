package com.nothomealone.notes.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.notes.data.Note
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_conflict_discard_mine
import com.nothomealone.resources.notes_conflict_hint
import com.nothomealone.resources.notes_conflict_keep_mine
import com.nothomealone.resources.notes_conflict_save_mine
import com.nothomealone.resources.notes_conflict_saved_by
import com.nothomealone.resources.notes_conflict_their_version
import com.nothomealone.resources.notes_conflict_title
import com.nothomealone.resources.notes_untitled
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** Which of the conflict's ways out is being carried out, if any. */
enum class ConflictBusy { SaveMine, KeepMine }

/**
 * Design 8.6: a save refused because [note] was saved since the member's edit started. The sheet names who
 * saved it ([savedByName]) and shows the newer title and text read-only, while the member's own stay in the
 * editor behind it; then the three ways out. It has no handle to close it: the scrim, a swipe and system
 * back do nothing (docs/mobile-app/decisions/0015), as every way out leaves no draft that would only clash
 * again. Shown while [visible]; tagged `save-conflict`.
 */
@Composable
fun SaveConflictSheet(
    visible: Boolean,
    note: Note,
    savedByName: String,
    busy: ConflictBusy?,
    onSaveMine: () -> Unit,
    onKeepMine: () -> Unit,
    onDiscardMine: () -> Unit,
) {
    val sheet = rememberBottomSheetState()
    LaunchedEffect(visible) { if (visible) sheet.expand() else sheet.hide() }
    BottomSheet(
        state = sheet,
        onDismiss = {},
        title = stringResource(Res.string.notes_conflict_title),
        dismissable = false,
        modifier = Modifier.testTag("save-conflict"),
        footer = {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space3),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            ) {
                Button(
                    text = stringResource(Res.string.notes_conflict_save_mine),
                    onClick = onSaveMine,
                    loading = busy == ConflictBusy.SaveMine,
                    enabled = busy != ConflictBusy.KeepMine,
                    modifier = Modifier.fillMaxWidth().testTag("conflict-save-mine"),
                )
                Button(
                    text = stringResource(Res.string.notes_conflict_keep_mine),
                    onClick = onKeepMine,
                    variant = ButtonVariant.Secondary,
                    loading = busy == ConflictBusy.KeepMine,
                    enabled = busy != ConflictBusy.SaveMine,
                    modifier = Modifier.fillMaxWidth().testTag("conflict-keep-mine"),
                )
                Button(
                    text = stringResource(Res.string.notes_conflict_discard_mine),
                    onClick = onDiscardMine,
                    variant = ButtonVariant.DangerGhost,
                    enabled = busy == null,
                    modifier = Modifier.fillMaxWidth().testTag("conflict-discard-mine"),
                )
            }
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Text(
                text = stringResource(Res.string.notes_conflict_saved_by, savedByName),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
            TheirVersion(note = note, savedByName = savedByName)
            Text(
                text = stringResource(Res.string.notes_conflict_hint),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
        }
    }
}

/** "Tomek's version": the newer title and text, read-only, on the sunken colour. */
@Composable
private fun TheirVersion(
    note: Note,
    savedByName: String,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(colors.muted, shape)
                .border(width = NhaSpacing.spacePx, color = colors.border, shape = shape)
                .padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Text(
            text = stringResource(Res.string.notes_conflict_their_version, savedByName),
            style = NhaTheme.typography.label,
            color = colors.mutedForeground,
        )
        Text(
            text = note.title.ifBlank { stringResource(Res.string.notes_untitled) },
            style = NhaTheme.typography.cardTitle,
            color = colors.foreground,
        )
        MarkdownView(markdown = note.text)
    }
}
