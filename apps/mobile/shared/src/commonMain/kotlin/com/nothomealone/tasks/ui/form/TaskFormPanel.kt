package com.nothomealone.tasks.ui.form

import androidx.compose.foundation.text.input.clearText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.resources.Res
import com.nothomealone.resources.tasks_form_create
import com.nothomealone.resources.tasks_form_edit_title
import com.nothomealone.resources.tasks_form_mobile_save
import com.nothomealone.resources.tasks_form_new_title
import com.nothomealone.resources.tasks_form_save_failed
import com.nothomealone.shell.rememberOwnViewModelStoreOwner
import com.nothomealone.tasks.data.Task
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * The task form (design 9.3) for [request] in the dock's panel: the name, whom it is given to, when it is due and, for
 * a Parent while Rewards is on, its points, then the rest under "Add more" until it is set. The day with its time, the
 * repeat and a step open in panels over it, which keep the draft; with changes it asks before it closes. The task the
 * server returned goes to [onSaved], which takes the form away; a save that failed says so on [snackbar] and keeps it.
 */
@Composable
internal fun taskFormPanel(
    request: TaskFormRequest,
    snackbar: SnackbarHostState,
    onClose: () -> Unit,
    onSaved: (Task) -> Unit,
    viewModel: TaskFormViewModel =
        koinViewModel(viewModelStoreOwner = rememberOwnViewModelStoreOwner(request)) { parametersOf(request) },
): DockPanel {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val fields = remember(viewModel) { TaskFormFields(viewModel.uiState.value.draft, viewModel.uiState.value.isNew) }
    val currentOnSaved by rememberUpdatedState(onSaved)
    LaunchedEffect(viewModel) { viewModel.saved.collect { currentOnSaved(it) } }
    LaunchedEffect(viewModel, fields) {
        snapshotFlow { Triple(fields.title.text.toString(), fields.description.text.toString(), fields.points.text.toString()) }
            .collect { viewModel.onDraftChange { fields.writeTo(this) } }
    }
    LaunchedEffect(uiState.saveFailure) {
        if (uiState.saveFailure == TaskSaveFailure.Failed) snackbar.show(getString(Res.string.tasks_form_save_failed))
    }

    fields.picker?.let { return taskPickerPanel(it, fields, uiState, viewModel) }
    return DockPanel(
        key = "task-form",
        title = stringResource(if (uiState.isNew) Res.string.tasks_form_new_title else Res.string.tasks_form_edit_title),
        onClose = onClose,
        hasUnsavedChanges = uiState.hasChanges || fields.newStep.text.isNotBlank(),
        // A checklist makes the form long, so it doesn't grow under the finger.
        fullHeight = fields.opened.steps.isNotEmpty(),
        scroll = fields.scroll,
        row = {
            DockButtonRow(
                text = stringResource(if (uiState.isNew) Res.string.tasks_form_create else Res.string.tasks_form_mobile_save),
                onClick = {
                    // What was typed last may not have reached the draft yet.
                    viewModel.onDraftChange { fields.writeTo(this).withTypedStep(fields.newStep.text.toString()) }
                    fields.newStep.clearText()
                    viewModel.onSave()
                },
                busy = uiState.saving,
                modifier = Modifier.testTag("task-form-save"),
            )
        },
    ) {
        TaskFormFieldsContent(fields, uiState, viewModel)
    }
}

private fun TaskDraft.withTypedStep(text: String): TaskDraft = if (text.isBlank()) this else withStepAdded(text.trim())
