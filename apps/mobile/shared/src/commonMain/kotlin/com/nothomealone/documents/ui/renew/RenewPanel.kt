package com.nothomealone.documents.ui.renew

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.form.DocumentSaveFailure
import com.nothomealone.documents.ui.form.FormFilesActions
import com.nothomealone.documents.ui.form.FormFilesSection
import com.nothomealone.documents.ui.form.FormPanelState
import com.nothomealone.documents.ui.form.FormPicker
import com.nothomealone.documents.ui.form.PickedValueRow
import com.nothomealone.documents.ui.form.expiryDatePanel
import com.nothomealone.documents.ui.form.moveFilePanel
import com.nothomealone.documents.ui.form.otherEditor
import com.nothomealone.documents.ui.form.rememberFormFilesActions
import com.nothomealone.documents.ui.form.sendingText
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_mobile_files_at_least_one
import com.nothomealone.resources.documents_mobile_form_offline
import com.nothomealone.resources.documents_mobile_renewal_changed
import com.nothomealone.resources.documents_mobile_renewal_changed_by
import com.nothomealone.resources.documents_mobile_renewal_failed
import com.nothomealone.resources.documents_mobile_renewal_no_date
import com.nothomealone.resources.documents_mobile_renewal_pick_date
import com.nothomealone.resources.documents_mobile_renewal_submit
import com.nothomealone.resources.documents_mobile_renewal_until
import com.nothomealone.resources.documents_renewal_hint
import com.nothomealone.resources.documents_renewal_new_date
import com.nothomealone.resources.documents_renewal_new_files
import com.nothomealone.resources.documents_renewal_not_later
import com.nothomealone.resources.documents_renewal_title
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SnackbarHostState
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Renews [document] in the dock's panel: its new date, after the one it has, and its new files, picked into [tray] and
 * let go of when it is given up, or once the document is [gone] from the member's sight. Changed by someone meanwhile, it
 * says by whom and keeps what was picked. The document as renewed goes to [onRenewed].
 */
@Composable
internal fun renewPanel(
    document: FamilyDocument,
    tray: String,
    snackbar: SnackbarHostState,
    onClose: () -> Unit,
    onRenewed: (FamilyDocument) -> Unit,
    gone: Boolean = false,
    viewModel: RenewViewModel = koinViewModel(key = tray) { parametersOf(document, tray) },
): DockPanel {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val panel = remember(viewModel) { FormPanelState() }
    val files = rememberFormFilesActions(viewModel.files, snackbar)
    val currentOnRenewed by rememberUpdatedState(onRenewed)
    LaunchedEffect(viewModel) { viewModel.renewed.collect { currentOnRenewed(it) } }
    LaunchedEffect(uiState.failure) {
        if (uiState.failure == DocumentSaveFailure.Failed) snackbar.show(getString(Res.string.documents_mobile_renewal_failed))
    }

    fun giveUp() {
        viewModel.onDiscard()
        onClose()
    }
    LaunchedEffect(gone) { if (gone) giveUp() }

    renewPickerPanel(panel, uiState, viewModel)?.let { return it }
    val title = stringResource(Res.string.documents_renewal_title, document.summary.title)
    return DockPanel(
        key = "document-renew",
        title = title,
        // Once sent, it can't be given up: its files belong to the document by then.
        onClose = { if (!uiState.renewing) giveUp() },
        hasUnsavedChanges = uiState.hasChanges && !uiState.renewing,
        scroll = panel.scroll,
        row = { RenewRow(uiState, viewModel::onRenew) },
    ) {
        PanelTitle(
            title = title,
            supporting =
                uiState.now?.let { stringResource(Res.string.documents_mobile_renewal_until, dateText(it).resolve()) }
                    ?: stringResource(Res.string.documents_mobile_renewal_no_date),
        )
        RenewContent(uiState, panel, files)
    }
}

/** The panel open over Renew, if any. */
@Composable
private fun renewPickerPanel(
    panel: FormPanelState,
    uiState: RenewUiState,
    viewModel: RenewViewModel,
): DockPanel? =
    when (val picker = panel.picker) {
        FormPicker.Date -> {
            uiState.viewer.today?.let { today ->
                expiryDatePanel(
                    title = stringResource(Res.string.documents_renewal_new_date),
                    date = uiState.newDate,
                    from = maxOf(today, uiState.now ?: today),
                    today = today,
                    onSet = {
                        viewModel.onDateChange(it)
                        panel.closePicker()
                    },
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

        FormPicker.Category, FormPicker.LeaveForRenew, null -> {
            null
        }
    }

/** What Renew asks for: the new date and the new files, and what stays as it was. */
@Composable
internal fun RenewContent(
    uiState: RenewUiState,
    panel: FormPanelState,
    files: FormFilesActions,
) {
    uiState.changedMeanwhile?.let { changed ->
        val name =
            uiState.viewer
                .otherEditor(changed.by)
                ?.member
                ?.displayName
        PanelError(
            name?.let { stringResource(Res.string.documents_mobile_renewal_changed_by, it) }
                ?: stringResource(Res.string.documents_mobile_renewal_changed),
        )
    }
    PickedValueRow(
        label = stringResource(Res.string.documents_renewal_new_date),
        icon = Res.drawable.ic_calendar,
        value = uiState.newDate?.let { dateText(it).resolve() } ?: stringResource(Res.string.documents_mobile_renewal_pick_date),
        onClick = { panel.picker = FormPicker.Date },
        enabled = uiState.viewer.today != null,
        modifier = Modifier.testTag("document-renew-date"),
    )
    uiState.now?.takeIf { uiState.notLater }?.let {
        PanelError(stringResource(Res.string.documents_renewal_not_later, dateText(it).resolve()))
    }
    FormFilesSection(
        files = uiState.files,
        label = stringResource(Res.string.documents_renewal_new_files),
        none = stringResource(Res.string.documents_mobile_files_at_least_one),
        maxFileSize = uiState.maxFileSize,
        failure = uiState.failure,
        panel = panel,
        actions = files,
    )
    PanelHint(stringResource(Res.string.documents_renewal_hint))
}

@Composable
private fun RenewRow(
    uiState: RenewUiState,
    onRenew: () -> Unit,
) {
    val sending = sendingText(uiState.files)
    val offline = uiState.viewer.offline
    DockButtonRow(
        text =
            when {
                offline -> stringResource(Res.string.documents_mobile_form_offline)
                else -> sending ?: stringResource(Res.string.documents_mobile_renewal_submit)
            },
        icon = if (!offline && sending == null) Res.drawable.ic_refresh_cw else null,
        onClick = onRenew,
        enabled = uiState.ready,
        busy = uiState.renewing,
        modifier = Modifier.testTag("document-renew"),
    )
}
