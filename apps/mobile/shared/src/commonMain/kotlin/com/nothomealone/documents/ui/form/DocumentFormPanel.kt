package com.nothomealone.documents.ui.form

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_form_add
import com.nothomealone.resources.documents_form_edit_title
import com.nothomealone.resources.documents_form_expires
import com.nothomealone.resources.documents_form_new_title
import com.nothomealone.resources.documents_form_save
import com.nothomealone.resources.documents_form_save_and_delete
import com.nothomealone.resources.documents_mobile_form_offline
import com.nothomealone.resources.documents_mobile_form_save_failed
import com.nothomealone.resources.ic_plus
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.discardPanel
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * The form of a document for [request] in the dock's panel: its name, its files with how far each is, its category and
 * its date, and a note. The category and the date open in panels over it, which keep the draft; with changes it asks
 * before it closes. Saved, the document goes to [onSaved]. Saved by someone else meanwhile, it asks whose version stays.
 * Its picked files wait in [tray] and go when the form is given up, through [onClose] or [onRenewInstead], or once the
 * document is [gone] from the member's sight.
 */
@Composable
internal fun documentFormPanel(
    request: DocumentFormRequest,
    tray: String,
    snackbar: SnackbarHostState,
    onClose: () -> Unit,
    onSaved: (FamilyDocument) -> Unit,
    onRenewInstead: () -> Unit = {},
    gone: Boolean = false,
    viewModel: DocumentFormViewModel = koinViewModel(key = tray) { parametersOf(request, tray) },
): DockPanel {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val fields = remember(viewModel) { DocumentFormFields(viewModel.uiState.value.draft, viewModel.uiState.value.isNew) }
    val files = rememberFormFilesActions(viewModel.files, snackbar)
    val currentOnSaved by rememberUpdatedState(onSaved)
    LaunchedEffect(viewModel) { viewModel.saved.collect { currentOnSaved(it) } }
    LaunchedEffect(viewModel, fields) {
        snapshotFlow { fields.title.text.toString() to fields.note.text.toString() }
            .collect { viewModel.onDraftChange { fields.writeTo(this) } }
    }
    LaunchedEffect(uiState.conflict) { if (uiState.conflict != null) fields.show(uiState.draft) }
    LaunchedEffect(uiState.failure) {
        if (uiState.failure == DocumentSaveFailure.Failed) snackbar.show(getString(Res.string.documents_mobile_form_save_failed))
    }

    fun giveUp(then: () -> Unit) {
        viewModel.onDiscard()
        then()
    }
    LaunchedEffect(gone) { if (gone) giveUp(onClose) }

    // Saving mine over it shows the form at work, as its question is answered.
    uiState.conflict?.takeIf { !uiState.saving }?.let { saved ->
        return conflictPanel(
            saved = saved,
            mine = uiState.draft,
            files = uiState.files,
            viewer = uiState.viewer,
            onOpenSaved = { giveUp(onClose) },
            onSaveMine = viewModel::onSave,
        )
    }
    documentPickerPanel(fields, uiState, viewModel, onRenewInstead = { giveUp(onRenewInstead) })?.let { return it }
    return DockPanel(
        key = "document-form",
        title = formTitle(request),
        // Once sent, it can't be given up: its files belong to the document by then.
        onClose = { if (!uiState.saving) giveUp(onClose) },
        hasUnsavedChanges = uiState.hasChanges && !uiState.saving,
        scroll = fields.panel.scroll,
        row = {
            SaveRow(uiState) {
                // What was typed last may not have reached the draft yet.
                viewModel.onDraftChange { fields.writeTo(this) }
                viewModel.onSave()
            }
        },
    ) {
        DocumentFormContent(
            fields = fields,
            uiState = uiState,
            files = files,
            onRenewInstead = {
                // The removed file stays with Renew; what else was typed or picked would be lost.
                if (uiState.typed || uiState.files.pickedCount > 0) {
                    fields.open(FormPicker.LeaveForRenew)
                } else {
                    giveUp(onRenewInstead)
                }
            },
        )
    }
}

@Composable
private fun formTitle(request: DocumentFormRequest): String =
    when (request) {
        is DocumentFormRequest.New -> stringResource(Res.string.documents_form_new_title)
        is DocumentFormRequest.Edit -> stringResource(Res.string.documents_form_edit_title, request.document.summary.title)
    }

/** The panel open over the form, if any. */
@Composable
private fun documentPickerPanel(
    fields: DocumentFormFields,
    uiState: DocumentFormUiState,
    viewModel: DocumentFormViewModel,
    onRenewInstead: () -> Unit,
): DockPanel? {
    val panel = fields.panel

    fun set(change: DocumentDraft.() -> DocumentDraft) {
        viewModel.onDraftChange(change)
        panel.closePicker()
    }
    return when (val picker = panel.picker) {
        FormPicker.Category -> {
            categoryPanel(uiState.draft.category, onSet = { set { copy(category = it) } }, onClose = panel::closePicker)
        }

        FormPicker.Date -> {
            uiState.viewer.today?.let { today ->
                expiryDatePanel(
                    title = stringResource(Res.string.documents_form_expires),
                    date = uiState.draft.expiresOn ?: today,
                    from = today,
                    today = today,
                    onSet = { set { copy(expiresOn = it) } },
                    onClear = { set { copy(expiresOn = null) } },
                    onClose = panel::closePicker,
                )
            }
        }

        is FormPicker.MoveFile -> {
            moveFilePanel(
                fileId = picker.fileId,
                files = uiState.files.files,
                onMove = { to ->
                    viewModel.files.onMove(picker.fileId, to)
                    panel.closePicker()
                },
                onClose = panel::closePicker,
            )
        }

        FormPicker.LeaveForRenew -> {
            discardPanel(onDiscard = onRenewInstead, onClose = panel::closePicker)
        }

        null -> {
            null
        }
    }
}

@Composable
private fun SaveRow(
    uiState: DocumentFormUiState,
    onSave: () -> Unit,
) {
    val files = uiState.files
    val sending = sendingText(files)
    val offline = uiState.viewer.offline
    DockButtonRow(
        text =
            when {
                offline -> {
                    stringResource(Res.string.documents_mobile_form_offline)
                }

                sending != null -> {
                    sending
                }

                uiState.isNew -> {
                    stringResource(Res.string.documents_form_add)
                }

                files.removedCount > 0 -> {
                    pluralStringResource(
                        Res.plurals.documents_form_save_and_delete,
                        files.removedCount,
                        files.removedCount,
                    )
                }

                else -> {
                    stringResource(Res.string.documents_form_save)
                }
            },
        icon = if (uiState.isNew && !offline && sending == null) Res.drawable.ic_plus else null,
        onClick = onSave,
        // A failed file says so in its own row.
        enabled = !offline && files.ready && !files.tooMany,
        busy = uiState.saving,
        modifier = Modifier.testTag("document-form-save"),
    )
}
