package com.nothomealone.tasks.ui.form

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.then
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.repeat.RepeatSheet
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_points_need_rewards
import com.nothomealone.resources.common_repeat_doesnt_repeat
import com.nothomealone.resources.common_repeat_label
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.tasks_categories_cleaning
import com.nothomealone.resources.tasks_categories_cooking
import com.nothomealone.resources.tasks_categories_homework
import com.nothomealone.resources.tasks_categories_other
import com.nothomealone.resources.tasks_categories_outdoor
import com.nothomealone.resources.tasks_categories_pet_care
import com.nothomealone.resources.tasks_categories_self_care
import com.nothomealone.resources.tasks_categories_shopping
import com.nothomealone.resources.tasks_form_add_step
import com.nothomealone.resources.tasks_form_assignee
import com.nothomealone.resources.tasks_form_assignee_not_allowed
import com.nothomealone.resources.tasks_form_category
import com.nothomealone.resources.tasks_form_create
import com.nothomealone.resources.tasks_form_description
import com.nothomealone.resources.tasks_form_due_date
import com.nothomealone.resources.tasks_form_due_time
import com.nothomealone.resources.tasks_form_due_time_needs_date
import com.nothomealone.resources.tasks_form_edit_title
import com.nothomealone.resources.tasks_form_mobile_discard
import com.nothomealone.resources.tasks_form_mobile_discard_body
import com.nothomealone.resources.tasks_form_mobile_discard_title
import com.nothomealone.resources.tasks_form_mobile_keep_editing
import com.nothomealone.resources.tasks_form_mobile_no_due_date
import com.nothomealone.resources.tasks_form_mobile_no_due_time
import com.nothomealone.resources.tasks_form_mobile_reminders_follow
import com.nothomealone.resources.tasks_form_mobile_reminders_follow_yours
import com.nothomealone.resources.tasks_form_mobile_remove_due_date
import com.nothomealone.resources.tasks_form_mobile_remove_due_time
import com.nothomealone.resources.tasks_form_new_title
import com.nothomealone.resources.tasks_form_points
import com.nothomealone.resources.tasks_form_points_hint
import com.nothomealone.resources.tasks_form_points_invalid
import com.nothomealone.resources.tasks_form_priority
import com.nothomealone.resources.tasks_form_private
import com.nothomealone.resources.tasks_form_private_hint
import com.nothomealone.resources.tasks_form_remove_step
import com.nothomealone.resources.tasks_form_save
import com.nothomealone.resources.tasks_form_save_failed
import com.nothomealone.resources.tasks_form_step
import com.nothomealone.resources.tasks_form_step_placeholder
import com.nothomealone.resources.tasks_form_steps
import com.nothomealone.resources.tasks_form_title
import com.nothomealone.resources.tasks_form_title_required
import com.nothomealone.resources.tasks_priorities_high
import com.nothomealone.resources.tasks_priorities_low
import com.nothomealone.resources.tasks_priorities_medium
import com.nothomealone.resources.tasks_task_anyone
import com.nothomealone.resources.tasks_task_unknown_member
import com.nothomealone.shell.memberColor
import com.nothomealone.tasks.data.CHECKLIST_STEP_MAX_LENGTH
import com.nothomealone.tasks.data.TASK_DESCRIPTION_MAX_LENGTH
import com.nothomealone.tasks.data.TASK_TITLE_MAX_LENGTH
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.DateField
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.Menu
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.PickerField
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.components.TimeField
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 9.3: the New task and Edit form for [request] in a full-height sheet, [TaskFormContent] wired to
 * [viewModel]. It opens as it is composed; a save answers the task the server returned through [onSaved] and
 * closes it, and [onDismiss] follows once the sheet closed, saved or not. The host gives each opening its own
 * view model, so a form opened again starts afresh.
 */
@Composable
fun TaskFormSheet(
    request: TaskFormRequest,
    onDismiss: () -> Unit,
    onSaved: (Task) -> Unit,
    viewModel: TaskFormViewModel = koinViewModel(key = "task-form-$request") { parametersOf(request) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val state = rememberBottomSheetState(fullHeight = true)
    val currentOnSaved by rememberUpdatedState(onSaved)
    LaunchedEffect(state) { state.show() }
    LaunchedEffect(viewModel) {
        viewModel.saved.collect { task ->
            currentOnSaved(task)
            state.hide()
        }
    }
    TaskFormContent(
        state = state,
        uiState = uiState,
        actions = TaskFormActions(onDismiss = onDismiss, onDraftChange = viewModel::onDraftChange, onSave = viewModel::onSave),
    )
}

/** What the task form's controls do. */
class TaskFormActions(
    val onDismiss: () -> Unit = {},
    val onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit = {},
    val onSave: () -> Unit = {},
)

/**
 * The form as drawn from [uiState], in the sheet [state] moves, in the design's order: the title, whom it is given
 * to (not for a private task, which stays its owner's), the due date and time, the repeat, the points for a Parent
 * while Rewards is on ([TaskFormUiState.showsPoints]), whose reminders it follows, then the category, the priority, Private on a new task, the steps and the description;
 * "Make the task", or "Save changes", at the foot. Closing with changes asks first.
 */
@Composable
internal fun TaskFormContent(
    state: BottomSheetState,
    uiState: TaskFormUiState,
    actions: TaskFormActions,
) {
    val scope = rememberCoroutineScope()
    var discarding by remember { mutableStateOf(false) }
    val repeatSheet = rememberBottomSheetState()
    val draft = uiState.draft
    BottomSheet(
        state = state,
        onDismiss = actions.onDismiss,
        title = stringResource(if (uiState.isNew) Res.string.tasks_form_new_title else Res.string.tasks_form_edit_title),
        dismissable = !uiState.hasChanges,
        onDismissBlocked = { discarding = true },
        footer = {
            Button(
                text = stringResource(if (uiState.isNew) Res.string.tasks_form_create else Res.string.tasks_form_save),
                onClick = actions.onSave,
                enabled = uiState.canSave,
                loading = uiState.saving,
                modifier = Modifier.fillMaxWidth().testTag("task-form-save"),
            )
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            uiState.saveFailure?.let { failure ->
                val text =
                    when (failure) {
                        TaskSaveFailure.AssigneeNotAllowed -> Res.string.tasks_form_assignee_not_allowed
                        TaskSaveFailure.PointsNeedRewards -> Res.string.common_errors_points_need_rewards
                        TaskSaveFailure.Failed -> Res.string.tasks_form_save_failed
                    }
                Alert(text = stringResource(text), variant = AlertVariant.Danger)
            }
            TitleField(
                initial = draft.title,
                needsTitle = TaskFieldError.NeedsTitle in uiState.errors,
                onDraftChange = actions.onDraftChange,
            )
            if (!draft.private) AssigneeField(uiState = uiState, onDraftChange = actions.onDraftChange)
            DueFields(uiState = uiState, onDraftChange = actions.onDraftChange)
            PickerField(
                label = stringResource(Res.string.common_repeat_label),
                value = draft.repeat?.let { repeatSummaryText(it) } ?: stringResource(Res.string.common_repeat_doesnt_repeat),
                icon = Res.drawable.ic_repeat,
                onClick = { scope.launch { repeatSheet.show() } },
                enabled = draft.dueDate != null,
            )
            if (uiState.showsPoints) PointsField(initial = draft.points, errors = uiState.errors, onDraftChange = actions.onDraftChange)
            RemindersAlert(uiState)
            CategoryField(category = draft.category, onDraftChange = actions.onDraftChange)
            PriorityField(priority = draft.priority, onDraftChange = actions.onDraftChange)
            if (uiState.isNew) PrivateField(private = draft.private, onDraftChange = actions.onDraftChange)
            StepsField(draft = draft, onDraftChange = actions.onDraftChange)
            DescriptionField(initial = draft.description, onDraftChange = actions.onDraftChange)
        }
    }
    RepeatSheet(
        state = repeatSheet,
        repeat = draft.repeat,
        firstDate = draft.dueDate ?: uiState.today,
        onRepeatChange = { repeat -> actions.onDraftChange { copy(repeat = repeat) } },
    )
    Dialog(
        visible = discarding,
        title = stringResource(Res.string.tasks_form_mobile_discard_title),
        text = stringResource(Res.string.tasks_form_mobile_discard_body),
        confirm =
            DialogAction(stringResource(Res.string.tasks_form_mobile_discard)) {
                discarding = false
                scope.launch { state.hide() }
            },
        dismiss = DialogAction(stringResource(Res.string.tasks_form_mobile_keep_editing)) { discarding = false },
        destructive = true,
    )
}

/** A text field's typed text, from [initial], sent to the draft through [onText] as it changes. */
@Composable
private fun rememberDraftText(
    initial: String,
    onText: (String) -> Unit,
): TextFieldState {
    val text = rememberTextFieldState(initial)
    val currentOnText by rememberUpdatedState(onText)
    LaunchedEffect(text) { snapshotFlow { text.text.toString() }.collect { currentOnText(it) } }
    return text
}

@Composable
private fun TitleField(
    initial: String,
    needsTitle: Boolean,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    val text = rememberDraftText(initial) { title -> onDraftChange { copy(title = title) } }
    Field(
        label = stringResource(Res.string.tasks_form_title),
        error = if (needsTitle) stringResource(Res.string.tasks_form_title_required) else null,
    ) { control ->
        Input(
            state = text,
            field = control,
            inputTransformation = InputTransformation.maxLength(TASK_TITLE_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
    }
}

/** Given to: Anyone, then each member who may be given the task, as chips with their avatars; one is chosen. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AssigneeField(
    uiState: TaskFormUiState,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    val chosen = uiState.draft.assigneeId
    Field(
        label = stringResource(Res.string.tasks_form_assignee),
        error =
            if (TaskFieldError.AssigneeNotAllowed in uiState.errors) stringResource(Res.string.tasks_form_assignee_not_allowed) else null,
    ) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            Chip(
                text = stringResource(Res.string.tasks_task_anyone),
                selected = chosen == null,
                onSelectedChange = { onDraftChange { copy(assigneeId = null) } },
                leadingIcon = Res.drawable.ic_users,
            )
            uiState.assignees.forEach { assignee ->
                val member = uiState.members.find { it.id == assignee.memberId }
                val name = assignee.displayName.ifEmpty { stringResource(Res.string.tasks_task_unknown_member) }
                Chip(
                    text = name,
                    selected = chosen == assignee.memberId,
                    onSelectedChange = { onDraftChange { copy(assigneeId = assignee.memberId) } },
                    leading = {
                        Avatar(name = name, color = memberColor(member?.colour), size = AvatarSize.Xs, photoUrl = member?.avatarUrl)
                    },
                )
            }
        }
    }
}

/**
 * The due date and, beside it, its time, each opening the system's picker; without a date there is no time to
 * pick, as a time needs a date. Under them, a way back to no date or no time, which the pickers have none of.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DueFields(
    uiState: TaskFormUiState,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    val draft = uiState.draft
    val dateLabel = stringResource(Res.string.tasks_form_due_date)
    val timeLabel = stringResource(Res.string.tasks_form_due_time)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.Top) {
            DateField(
                label = dateLabel,
                date = draft.dueDate,
                placeholder = stringResource(Res.string.tasks_form_mobile_no_due_date),
                pickFrom = uiState.today,
                onDateChange = { picked -> onDraftChange { withDueDate(picked) } },
                modifier = Modifier.weight(DATE_WEIGHT),
            )
            TimeField(
                label = timeLabel,
                time = draft.dueTime,
                placeholder = stringResource(Res.string.tasks_form_mobile_no_due_time),
                pickFrom = uiState.nextHour,
                onTimeChange = { picked -> onDraftChange { copy(dueTime = picked) } },
                modifier = Modifier.weight(1f),
                enabled = draft.dueDate != null,
            )
        }
        if (draft.dueDate == null) {
            Text(
                text = stringResource(Res.string.tasks_form_due_time_needs_date),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
        } else {
            // Each as wide as its words, so both fit on one row at 360 dp.
            FlowRow {
                Button(
                    text = stringResource(Res.string.tasks_form_mobile_remove_due_date),
                    onClick = { onDraftChange { withDueDate(null) } },
                    variant = ButtonVariant.Ghost,
                    modifier = Modifier.width(IntrinsicSize.Max),
                )
                if (draft.dueTime != null) {
                    Button(
                        text = stringResource(Res.string.tasks_form_mobile_remove_due_time),
                        onClick = { onDraftChange { copy(dueTime = null) } },
                        variant = ButtonVariant.Ghost,
                        modifier = Modifier.width(IntrinsicSize.Max),
                    )
                }
            }
        }
    }
}

/**
 * The points a Parent gives the task, a whole number from 0 to 100, typed in digits, with the web's hint that a
 * Child's task with points waits for approval; the server's refusal while Rewards is off shows here too.
 */
@Composable
private fun PointsField(
    initial: String,
    errors: Set<TaskFieldError>,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    val text = rememberDraftText(initial) { points -> onDraftChange { copy(points = points) } }
    val error =
        when {
            TaskFieldError.PointsNeedRewards in errors -> stringResource(Res.string.common_errors_points_need_rewards)
            TaskFieldError.PointsInvalid in errors -> stringResource(Res.string.tasks_form_points_invalid)
            else -> null
        }
    Field(label = stringResource(Res.string.tasks_form_points), error = error) { control ->
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.Top) {
            Input(
                state = text,
                field = control,
                modifier = Modifier.width(POINTS_WIDTH).testTag("task-form-points"),
                inputTransformation = remember { digitsOnly.then(InputTransformation.maxLength(POINTS_MAX_DIGITS)) },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            )
            Text(
                text = stringResource(Res.string.tasks_form_points_hint),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

private val digitsOnly = InputTransformation { if (!asCharSequence().all(Char::isDigit)) revertAllChanges() }

/**
 * Whose reminder setting reminds of the task (tasks 0012), as there is no reminder per task: the member's it is
 * given to, or the viewer's own for their private task. Only a task with a due date and someone to do it reminds.
 */
@Composable
private fun RemindersAlert(uiState: TaskFormUiState) {
    val draft = uiState.draft
    val person = if (draft.private) uiState.memberId else draft.assigneeId
    if (draft.dueDate == null || person == null) return
    val text =
        if (person == uiState.memberId) {
            stringResource(Res.string.tasks_form_mobile_reminders_follow_yours)
        } else {
            val known = uiState.assignees.find { it.memberId == person }?.displayName
            val name = if (known.isNullOrEmpty()) stringResource(Res.string.tasks_task_unknown_member) else known
            stringResource(Res.string.tasks_form_mobile_reminders_follow, name)
        }
    Alert(text = text, icon = Res.drawable.ic_bell)
}

/** The category, chosen from a menu of the server's fixed list. */
@Composable
private fun CategoryField(
    category: TaskCategory,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    Field(label = stringResource(Res.string.tasks_form_category)) {
        Menu(
            expanded = expanded,
            onExpandedChange = { expanded = it },
            anchor = {
                Button(
                    text = stringResource(categoryName(category)),
                    onClick = { expanded = true },
                    variant = ButtonVariant.Secondary,
                    trailingIcon = Res.drawable.ic_chevron_down,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
        ) {
            TaskCategory.entries.forEach { choice ->
                MenuItem(text = stringResource(categoryName(choice)), onClick = {
                    onDraftChange { copy(category = choice) }
                    expanded = false
                })
            }
        }
    }
}

@Composable
private fun PriorityField(
    priority: TaskPriority,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    val labels = TaskPriority.entries.associateWith { stringResource(priorityName(it)) }
    Field(label = stringResource(Res.string.tasks_form_priority)) {
        SegmentedControl(
            options = TaskPriority.entries,
            selected = priority,
            onSelectedChange = { choice -> onDraftChange { copy(priority = choice) } },
            optionLabel = { labels.getValue(it) },
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun PrivateField(
    private: Boolean,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    Column {
        Switch(
            checked = private,
            onCheckedChange = { checked -> onDraftChange { copy(private = checked) } },
            label = stringResource(Res.string.tasks_form_private),
        )
        Text(
            text = stringResource(Res.string.tasks_form_private_hint),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}

/**
 * The steps (tasks 0001), a row each to type in and remove, and "Add a step" under them while fewer than 50; a
 * step just added takes the focus, and an emptied one is left out when the task is saved.
 */
@Composable
private fun StepsField(
    draft: TaskDraft,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    var focusKey by remember { mutableStateOf<Int?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        Text(text = stringResource(Res.string.tasks_form_steps), style = NhaTheme.typography.label, color = NhaTheme.colors.foreground)
        draft.steps.forEachIndexed { index, step ->
            key(step.key) {
                StepRow(
                    step = step,
                    number = index + 1,
                    focus = step.key == focusKey,
                    onFocused = { focusKey = null },
                    onDraftChange = onDraftChange,
                )
            }
        }
        Button(
            text = stringResource(Res.string.tasks_form_add_step),
            onClick = {
                focusKey = draft.nextStepKey
                onDraftChange { withStepAdded() }
            },
            variant = ButtonVariant.Ghost,
            enabled = draft.canAddStep,
            leadingIcon = Res.drawable.ic_plus,
            modifier = Modifier.testTag("task-form-add-step"),
        )
    }
}

@Composable
private fun StepRow(
    step: StepDraft,
    number: Int,
    focus: Boolean,
    onFocused: () -> Unit,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    val text = rememberDraftText(step.text) { typed -> onDraftChange { withStepText(step.key, typed) } }
    val focusRequester = remember { FocusRequester() }
    if (focus) {
        LaunchedEffect(Unit) {
            focusRequester.requestFocus()
            onFocused()
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1), verticalAlignment = Alignment.CenterVertically) {
        Input(
            state = text,
            modifier = Modifier.weight(1f).focusRequester(focusRequester),
            placeholder = stringResource(Res.string.tasks_form_step_placeholder),
            contentDescription = stringResource(Res.string.tasks_form_step, number.toString()),
            inputTransformation = InputTransformation.maxLength(CHECKLIST_STEP_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
        IconButton(
            icon = Res.drawable.ic_x,
            contentDescription = stringResource(Res.string.tasks_form_remove_step, number.toString()),
            onClick = { onDraftChange { withoutStep(step.key) } },
        )
    }
}

@Composable
private fun DescriptionField(
    initial: String,
    onDraftChange: (TaskDraft.() -> TaskDraft) -> Unit,
) {
    val text = rememberDraftText(initial) { description -> onDraftChange { copy(description = description) } }
    Field(label = stringResource(Res.string.tasks_form_description)) { control ->
        Input(
            state = text,
            field = control,
            singleLine = false,
            inputTransformation = InputTransformation.maxLength(TASK_DESCRIPTION_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
    }
}

private fun categoryName(category: TaskCategory): StringResource =
    when (category) {
        TaskCategory.Homework -> Res.string.tasks_categories_homework
        TaskCategory.Cleaning -> Res.string.tasks_categories_cleaning
        TaskCategory.Cooking -> Res.string.tasks_categories_cooking
        TaskCategory.Outdoor -> Res.string.tasks_categories_outdoor
        TaskCategory.PetCare -> Res.string.tasks_categories_pet_care
        TaskCategory.SelfCare -> Res.string.tasks_categories_self_care
        TaskCategory.Shopping -> Res.string.tasks_categories_shopping
        TaskCategory.Other -> Res.string.tasks_categories_other
    }

private fun priorityName(priority: TaskPriority): StringResource =
    when (priority) {
        TaskPriority.Low -> Res.string.tasks_priorities_low
        TaskPriority.Medium -> Res.string.tasks_priorities_medium
        TaskPriority.High -> Res.string.tasks_priorities_high
    }

/** A date's share of a row it shares with a time. */
private const val DATE_WEIGHT = 1.6f

/** The points field's width, as the design's, room for 100. */
private val POINTS_WIDTH = 72.dp
private const val POINTS_MAX_DIGITS = 3
