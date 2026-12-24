package com.nothomealone.tasks.ui.form

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.repeat.repeatPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_down
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.tasks_form_mobile_change_step
import com.nothomealone.resources.tasks_form_mobile_delete_step
import com.nothomealone.resources.tasks_form_mobile_due
import com.nothomealone.resources.tasks_form_mobile_move_down
import com.nothomealone.resources.tasks_form_mobile_move_up
import com.nothomealone.resources.tasks_form_mobile_step_position
import com.nothomealone.resources.tasks_form_step
import com.nothomealone.resources.tasks_form_step_placeholder
import com.nothomealone.tasks.data.CHECKLIST_STEP_MAX_LENGTH
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.dateTimePanel
import org.jetbrains.compose.resources.stringResource

/** The panel of [picker] over the task form: what is set goes into the draft of [viewModel], and both return to the form. */
@Composable
internal fun taskPickerPanel(
    picker: TaskPicker,
    fields: TaskFormFields,
    uiState: TaskFormUiState,
    viewModel: TaskFormViewModel,
): DockPanel {
    val draft = uiState.draft

    fun set(change: TaskDraft.() -> TaskDraft) {
        viewModel.onDraftChange(change)
        fields.closePicker()
    }
    return when (picker) {
        is TaskPicker.Due -> {
            dateTimePanel(
                key = "task-due",
                title = stringResource(Res.string.tasks_form_mobile_due),
                date = draft.dueDate ?: uiState.today,
                time = draft.dueTime ?: uiState.nextHour.takeIf { picker.withTime },
                today = uiState.today,
                onSet = { date, time -> set { copy(dueDate = date, dueTime = time) } },
                onClose = fields::closePicker,
                timeFrom = uiState.nextHour,
            )
        }

        TaskPicker.Repeat -> {
            val firstDate = draft.dueDate ?: uiState.today
            repeatPanel(
                key = "task-repeat",
                repeat = draft.repeat,
                firstDate = firstDate,
                today = uiState.today,
                onSet = { repeat -> set { withRepeat(repeat, from = firstDate) } },
                onClose = fields::closePicker,
            )
        }

        is TaskPicker.Step -> {
            stepPanel(picker.key, draft, onSet = ::set, onClose = fields::closePicker)
        }
    }
}

/** A step on its own: its words to change, the way up and down the list, and its removal. */
@Composable
private fun stepPanel(
    key: Int,
    draft: TaskDraft,
    onSet: (TaskDraft.() -> TaskDraft) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val index = draft.steps.indexOfFirst { it.key == key }
    val last = draft.steps.lastIndex
    val step = draft.steps.getOrNull(index)
    val text = remember(key) { TextFieldState(step?.text.orEmpty()) }
    val title = stringResource(Res.string.tasks_form_mobile_step_position, (index + 1).toString(), (last + 1).toString())
    val label = stringResource(Res.string.tasks_form_step, (index + 1).toString())

    /** The words as typed stay with every act; a step left without any goes. */
    fun TaskDraft.withTyped(): TaskDraft {
        val typed = text.text.toString().trim()
        return if (typed.isEmpty()) withoutStep(key) else withStepText(key, typed)
    }

    fun move(to: Int): () -> Unit = { onSet { withStepMoved(key, to).withTyped() } }
    return DockPanel(
        key = "task-step-$key",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = text.text.toString().trim() != step?.text.orEmpty(),
        row = {
            DockButtonRow(
                text = stringResource(Res.string.tasks_form_mobile_change_step),
                onClick = { onSet { withTyped() } },
                modifier = Modifier.testTag("task-step-set"),
            )
        },
    ) {
        PanelTitle(title)
        PanelTextField(
            state = text,
            label = label,
            placeholder = stringResource(Res.string.tasks_form_step_placeholder),
            maxLength = CHECKLIST_STEP_MAX_LENGTH,
        )
        val moves =
            listOfNotNull(
                OptionTile(
                    label = stringResource(Res.string.tasks_form_mobile_move_up),
                    icon = Res.drawable.ic_arrow_up,
                    onClick = move(index - 1),
                ).takeIf { index > 0 },
                OptionTile(
                    label = stringResource(Res.string.tasks_form_mobile_move_down),
                    icon = Res.drawable.ic_arrow_down,
                    onClick = move(index + 1),
                ).takeIf { index < last },
            )
        if (moves.isNotEmpty()) OptionTiles(moves, Modifier.testTag("task-step-moves"))
        OptionRow(
            text = stringResource(Res.string.tasks_form_mobile_delete_step),
            icon = Res.drawable.ic_trash_2,
            onClick = { onSet { withoutStep(key) } },
            destructive = true,
        )
    }
}
