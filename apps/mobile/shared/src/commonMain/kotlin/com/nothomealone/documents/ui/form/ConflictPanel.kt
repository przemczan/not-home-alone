package com.nothomealone.documents.ui.form

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.documents.data.DocumentPerson
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.icon
import com.nothomealone.documents.ui.label
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_conflict_empty_note
import com.nothomealone.resources.documents_conflict_hint
import com.nothomealone.resources.documents_conflict_hint_unknown
import com.nothomealone.resources.documents_conflict_open
import com.nothomealone.resources.documents_conflict_open_unknown
import com.nothomealone.resources.documents_conflict_save_mine
import com.nothomealone.resources.documents_conflict_saved_at
import com.nothomealone.resources.documents_conflict_saved_note
import com.nothomealone.resources.documents_conflict_their_note
import com.nothomealone.resources.documents_conflict_title
import com.nothomealone.resources.documents_conflict_title_unknown
import com.nothomealone.resources.documents_conflict_your_note
import com.nothomealone.resources.documents_file_count
import com.nothomealone.resources.documents_files_label
import com.nothomealone.resources.documents_form_category
import com.nothomealone.resources.documents_form_expires
import com.nothomealone.resources.documents_form_no_date
import com.nothomealone.resources.documents_form_title
import com.nothomealone.resources.documents_mobile_conflict_your_changes
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_files
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Whom to name as the one who saved a document meanwhile; null for the member themselves, elsewhere, and for nobody known. */
internal fun DocumentsViewer.otherEditor(memberId: String?): DocumentPerson? =
    memberId?.let(people::person)?.takeIf { it.member != null && !it.isYou }

/**
 * Asks whose version stays, as [saved] was saved while the member edited: who saved it and when, both notes where they
 * differ, and what else of [mine], which already took over the rest of [saved], would be saved over it. Only its two
 * answers close it.
 */
@Composable
internal fun conflictPanel(
    saved: FamilyDocument,
    mine: DocumentDraft,
    files: FormFiles,
    viewer: DocumentsViewer,
    onOpenSaved: () -> Unit,
    onSaveMine: () -> Unit,
): DockPanel {
    val editor = viewer.otherEditor(saved.updatedBy)
    val name = editor?.member?.displayName
    val title =
        name?.let { stringResource(Res.string.documents_conflict_title, it) } ?: stringResource(Res.string.documents_conflict_title_unknown)
    return DockPanel(
        key = "document-conflict",
        title = title,
        onClose = {},
        locked = true,
        row = {
            DockButtonRow(
                text =
                    name?.let { stringResource(Res.string.documents_conflict_open, it) }
                        ?: stringResource(Res.string.documents_conflict_open_unknown),
                onClick = onOpenSaved,
                choices = listOf(DockChoice(stringResource(Res.string.documents_conflict_save_mine), onSaveMine)),
                hasCross = false,
                modifier = Modifier.testTag("document-conflict-open"),
            )
        },
    ) {
        val savedAt = clockText(saved.updatedAt.toLocalDateTime(viewer.zone).time)
        PanelTitle(title, supporting = stringResource(Res.string.documents_conflict_saved_at, savedAt))
        if (saved.note.trim() != mine.note.trim()) {
            NoteRow(
                title =
                    name?.let { stringResource(Res.string.documents_conflict_their_note, it) }
                        ?: stringResource(Res.string.documents_conflict_saved_note),
                note = saved.note,
                writer = editor,
            )
            NoteRow(
                title = stringResource(Res.string.documents_conflict_your_note),
                note = mine.note,
                writer = viewer.people.everyone.find { it.isYou },
            )
        }
        OwnChanges(documentDraftOf(saved), mine, files)
        PanelHint(
            name?.let { stringResource(Res.string.documents_conflict_hint, it) }
                ?: stringResource(Res.string.documents_conflict_hint_unknown),
        )
    }
}

@Composable
private fun NoteRow(
    title: String,
    note: String,
    writer: DocumentPerson?,
) = ScreenRow(
    title = title,
    supporting = note.ifBlank { stringResource(Res.string.documents_conflict_empty_note) },
    lead = writer?.member?.let { { Avatar(name = it.displayName, color = memberColor(it.colour), photoUrl = it.avatarUrl) } },
    wrap = true,
)

/** What else the member changed, each field as they have it; the notes stand above on their own. */
@Composable
private fun OwnChanges(
    saved: DocumentDraft,
    mine: DocumentDraft,
    files: FormFiles,
) {
    if (mine.copy(note = saved.note).isSameAs(saved) && !files.changed) return
    PanelLabel(stringResource(Res.string.documents_mobile_conflict_your_changes))
    if (mine.title.trim() != saved.title.trim()) {
        DetailRow(
            text = mine.title.trim(),
            icon = Res.drawable.ic_file_text,
            supporting = stringResource(Res.string.documents_form_title),
        )
    }
    if (files.changed) {
        DetailRow(
            text = pluralStringResource(Res.plurals.documents_file_count, files.count, files.count),
            icon = Res.drawable.ic_files,
            supporting = stringResource(Res.string.documents_files_label),
        )
    }
    if (mine.category != saved.category) {
        DetailRow(
            text = stringResource(mine.category.label),
            icon = mine.category.icon,
            supporting = stringResource(Res.string.documents_form_category),
        )
    }
    if (mine.expiresOn != saved.expiresOn) {
        DetailRow(
            text = mine.expiresOn?.let { dateText(it).resolve() } ?: stringResource(Res.string.documents_form_no_date),
            icon = Res.drawable.ic_calendar,
            supporting = stringResource(Res.string.documents_form_expires),
        )
    }
}
