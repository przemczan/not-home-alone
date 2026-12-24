package com.nothomealone.documents.ui.form

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.documents.data.MAX_FILES_PER_DOCUMENT
import com.nothomealone.documents.ui.icon
import com.nothomealone.documents.ui.label
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_files_label
import com.nothomealone.resources.documents_files_limits
import com.nothomealone.resources.documents_files_needs_file
import com.nothomealone.resources.documents_form_category
import com.nothomealone.resources.documents_form_expires
import com.nothomealone.resources.documents_form_needs_title
import com.nothomealone.resources.documents_form_note
import com.nothomealone.resources.documents_form_only_you
import com.nothomealone.resources.documents_form_renew_instead
import com.nothomealone.resources.documents_mobile_files_deleted_hint
import com.nothomealone.resources.documents_mobile_form_add_more
import com.nothomealone.resources.documents_mobile_form_add_note
import com.nothomealone.resources.documents_mobile_form_name
import com.nothomealone.resources.documents_mobile_form_none
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.AddMoreChip
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.RowArrow
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** The longest title and note the server takes (packages/contracts/src/documents/routes.ts). */
internal const val DOCUMENT_TITLE_MAX_LENGTH = 200
private const val NOTE_MAX_LENGTH = 5000

/** What the form's panel holds apart from the draft it started from: the texts as typed, and what [panel] keeps. */
@Stable
internal class DocumentFormFields(
    draft: DocumentDraft,
    isNew: Boolean,
) {
    val title = TextFieldState(draft.title)
    val note = TextFieldState(draft.note)
    val panel = FormPanelState()

    /** A new document without a name starts on it; back from a picker, the keyboard stays away. */
    var focusesTitle: Boolean by mutableStateOf(isNew && draft.title.isEmpty())
        private set
    var showsNote: Boolean by mutableStateOf(draft.note.isNotEmpty())
        private set
    var focusesNote: Boolean by mutableStateOf(false)
        private set

    fun open(picker: FormPicker) {
        panel.picker = picker
        focusesTitle = false
        focusesNote = false
    }

    fun addNote() {
        showsNote = true
        focusesNote = true
    }

    /** [draft] with the texts as typed. */
    fun writeTo(draft: DocumentDraft): DocumentDraft = draft.copy(title = title.text.toString(), note = note.text.toString())

    /** Shows the texts of [draft], which moved onto a newer document. */
    fun show(draft: DocumentDraft) {
        title.setTextAndPlaceCursorAtEnd(draft.title)
        note.setTextAndPlaceCursorAtEnd(draft.note)
        showsNote = showsNote || draft.note.isNotEmpty()
    }
}

/** The form's fields as drawn in its panel: its name, its files, its category and date, then its note. */
@Composable
internal fun DocumentFormContent(
    fields: DocumentFormFields,
    uiState: DocumentFormUiState,
    files: FormFilesActions,
    onRenewInstead: () -> Unit,
) {
    PanelNameField(
        state = fields.title,
        placeholder = stringResource(Res.string.documents_mobile_form_name),
        maxLength = DOCUMENT_TITLE_MAX_LENGTH,
        focusOnOpen = fields.focusesTitle,
        modifier = Modifier.testTag("document-form-title"),
    )
    if (uiState.needsTitle) PanelError(stringResource(Res.string.documents_form_needs_title))
    FormFilesSection(
        files = uiState.files,
        label = stringResource(Res.string.documents_files_label),
        none = stringResource(Res.string.documents_files_limits, MAX_FILES_PER_DOCUMENT),
        maxFileSize = uiState.maxFileSize,
        failure = uiState.failure,
        panel = fields.panel,
        actions = files,
    ) {
        if (uiState.needsFile) PanelError(stringResource(Res.string.documents_files_needs_file))
        if (uiState.files.removedCount > 0) DeletedFilesHint(onRenewInstead)
    }
    val draft = uiState.draft
    PickedValueRow(
        label = stringResource(Res.string.documents_form_category),
        icon = draft.category.icon,
        value = stringResource(draft.category.label),
        onClick = { fields.open(FormPicker.Category) },
        modifier = Modifier.testTag("document-form-category"),
    )
    PickedValueRow(
        label = stringResource(Res.string.documents_form_expires),
        icon = Res.drawable.ic_calendar,
        value = draft.expiresOn?.let { dateText(it).resolve() } ?: stringResource(Res.string.documents_mobile_form_none),
        onClick = { fields.open(FormPicker.Date) },
        enabled = uiState.viewer.today != null,
        modifier = Modifier.testTag("document-form-date"),
    )
    Note(fields)
    if (uiState.isNew) PanelHint(stringResource(Res.string.documents_form_only_you))
}

/** A deleted file has no way back, while Renew would keep it. */
@Composable
private fun DeletedFilesHint(onRenewInstead: () -> Unit) {
    PanelHint(stringResource(Res.string.documents_mobile_files_deleted_hint))
    OptionRow(
        text = stringResource(Res.string.documents_form_renew_instead),
        icon = Res.drawable.ic_refresh_cw,
        onClick = onRenewInstead,
    )
}

/** A field that opens a picker, with what is picked now at its end. */
@Composable
internal fun PickedValueRow(
    label: String,
    icon: DrawableResource,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) = OptionRow(
    text = label,
    icon = icon,
    value = value,
    onClick = onClick,
    enabled = enabled,
    trailing = { RowArrow() },
    modifier = modifier,
)

@Composable
private fun Note(fields: DocumentFormFields) {
    val label = stringResource(Res.string.documents_form_note)
    if (fields.showsNote) {
        PanelLabel(label)
        PanelTextField(
            state = fields.note,
            label = label,
            placeholder = stringResource(Res.string.documents_mobile_form_add_note),
            maxLength = NOTE_MAX_LENGTH,
            focusOnOpen = fields.focusesNote,
            modifier = Modifier.testTag("document-form-note"),
        )
    } else {
        PanelLabel(stringResource(Res.string.documents_mobile_form_add_more))
        ChipGroup { AddMoreChip(text = label, icon = Res.drawable.ic_notebook_pen, onClick = fields::addNote) }
    }
}
