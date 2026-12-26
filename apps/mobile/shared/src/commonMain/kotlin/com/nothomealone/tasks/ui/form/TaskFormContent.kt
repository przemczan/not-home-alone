package com.nothomealone.tasks.ui.form

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.members.Member
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_points_need_rewards
import com.nothomealone.resources.common_repeat_label
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_coins
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_flag
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_tag
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.tasks_form_add_step
import com.nothomealone.resources.tasks_form_assignee
import com.nothomealone.resources.tasks_form_assignee_not_allowed
import com.nothomealone.resources.tasks_form_category
import com.nothomealone.resources.tasks_form_description
import com.nothomealone.resources.tasks_form_mobile_add_description
import com.nothomealone.resources.tasks_form_mobile_add_more
import com.nothomealone.resources.tasks_form_mobile_due
import com.nothomealone.resources.tasks_form_mobile_name
import com.nothomealone.resources.tasks_form_mobile_no_date
import com.nothomealone.resources.tasks_form_mobile_other_day
import com.nothomealone.resources.tasks_form_mobile_time
import com.nothomealone.resources.tasks_form_mobile_today
import com.nothomealone.resources.tasks_form_mobile_tomorrow
import com.nothomealone.resources.tasks_form_points
import com.nothomealone.resources.tasks_form_points_hint
import com.nothomealone.resources.tasks_form_points_invalid
import com.nothomealone.resources.tasks_form_priority
import com.nothomealone.resources.tasks_form_private
import com.nothomealone.resources.tasks_form_private_hint
import com.nothomealone.resources.tasks_form_steps
import com.nothomealone.resources.tasks_form_title_required
import com.nothomealone.resources.tasks_priorities_high
import com.nothomealone.resources.tasks_priorities_low
import com.nothomealone.resources.tasks_priorities_medium
import com.nothomealone.resources.tasks_task_anyone
import com.nothomealone.resources.tasks_task_unknown_member
import com.nothomealone.tasks.data.CHECKLIST_STEP_MAX_LENGTH
import com.nothomealone.tasks.data.TASK_DESCRIPTION_MAX_LENGTH
import com.nothomealone.tasks.data.TASK_TITLE_MAX_LENGTH
import com.nothomealone.tasks.data.TaskAssignee
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.ui.categoryName
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.AddLineRow
import com.nothomealone.ui.components.AddMoreChip
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.QuantityRow
import com.nothomealone.ui.components.ReorderableRows
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.ValueRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.plus
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** The form's fields as drawn in its panel: what most tasks need, then what was added, then what still can be. */
@Composable
internal fun TaskFormFieldsContent(
    fields: TaskFormFields,
    uiState: TaskFormUiState,
    viewModel: TaskFormViewModel,
) {
    // The server's refusals of a field that no longer shows; any other failure is on the snackbar.
    when (uiState.saveFailure) {
        TaskSaveFailure.AssigneeNotAllowed -> PanelError(stringResource(Res.string.tasks_form_assignee_not_allowed))
        TaskSaveFailure.PointsNeedRewards -> PanelError(stringResource(Res.string.common_errors_points_need_rewards))
        TaskSaveFailure.Failed, null -> Unit
    }
    PanelNameField(
        state = fields.title,
        placeholder = stringResource(Res.string.tasks_form_mobile_name),
        maxLength = TASK_TITLE_MAX_LENGTH,
        focusOnOpen = fields.focusesTitle,
        modifier = Modifier.testTag("task-form-title"),
    )
    FieldError(uiState, TaskFieldError.NeedsTitle, Res.string.tasks_form_title_required)
    if (!uiState.draft.private) AssigneeChips(uiState, viewModel)
    DueChips(
        openedWith = fields.opened.dueDate,
        due = uiState.draft.dueDate,
        today = uiState.today,
        onDue = { date -> viewModel.onDraftChange { withDueDate(date) } },
        onOtherDay = { fields.open(TaskPicker.Due()) },
    )
    uiState.draft.dueTime?.let { time ->
        ValueRow(
            label = stringResource(Res.string.tasks_form_mobile_time),
            icon = Res.drawable.ic_clock,
            values = listOf(clockText(time)),
            onClick = { fields.open(TaskPicker.Due(withTime = true)) },
            modifier = Modifier.testTag("task-form-time"),
        )
    }
    if (uiState.showsPoints) Points(fields, uiState)
    SetExtras(fields, uiState, viewModel)
    AddMore(fields, uiState, viewModel)
}

@Composable
private fun FieldError(
    uiState: TaskFormUiState,
    error: TaskFieldError,
    text: StringResource,
) {
    if (error in uiState.errors) PanelError(stringResource(text))
}

/** Who the task is given to, with the server's refusal of the member picked under the chips. */
@Composable
private fun AssigneeChips(
    uiState: TaskFormUiState,
    viewModel: TaskFormViewModel,
) {
    val chosen = uiState.draft.assigneeId
    PanelLabel(stringResource(Res.string.tasks_form_assignee))
    AssigneeChoiceChips(
        assignees = uiState.assignees,
        members = uiState.members,
        isChosen = { it == chosen },
        onChoose = { viewModel.onDraftChange { copy(assigneeId = it) } },
    )
    FieldError(uiState, TaskFieldError.AssigneeNotAllowed, Res.string.tasks_form_assignee_not_allowed)
}

/**
 * Anyone, then each member who may be given the task, in their colours; [onChoose] gets null for Anyone. A caller
 * that has nothing chosen yet answers false to every [isChosen].
 */
@Composable
internal fun AssigneeChoiceChips(
    assignees: List<TaskAssignee>,
    members: List<Member>,
    isChosen: (String?) -> Boolean,
    onChoose: (String?) -> Unit,
) {
    ChipGroup {
        ChoiceChip(
            text = stringResource(Res.string.tasks_task_anyone),
            selected = isChosen(null),
            onSelectedChange = { onChoose(null) },
            onlyOne = true,
            icon = Res.drawable.ic_users,
        )
        assignees.forEach { assignee ->
            val member = members.find { it.id == assignee.memberId }
            val name = assignee.displayName.ifEmpty { stringResource(Res.string.tasks_task_unknown_member) }
            ChoiceChip(
                text = if (assignee.displayName.isEmpty()) name else greetingName(name),
                selected = isChosen(assignee.memberId),
                onSelectedChange = { onChoose(assignee.memberId) },
                onlyOne = true,
                leading = {
                    Avatar(name = name, color = memberColor(member?.colour), size = AvatarSize.Xs, photoUrl = member?.avatarUrl)
                },
            )
        }
    }
}

/** The task's own day first, then the usual ones and the one picked, "Other day" for the rest, and none. */
@Composable
internal fun DueChips(
    openedWith: LocalDate?,
    due: LocalDate?,
    today: LocalDate,
    onDue: (LocalDate?) -> Unit,
    onOtherDay: () -> Unit,
) {
    val tomorrow = today.plus(1, DateTimeUnit.DAY)
    PanelLabel(stringResource(Res.string.tasks_form_mobile_due))
    ChipGroup {
        listOfNotNull(openedWith, today, tomorrow, due).distinct().forEach { date ->
            ChoiceChip(
                text = dayName(date, today, tomorrow),
                selected = date == due,
                onSelectedChange = { onDue(date) },
                onlyOne = true,
            )
        }
        AddMoreChip(
            text = stringResource(Res.string.tasks_form_mobile_other_day),
            icon = Res.drawable.ic_calendar,
            onClick = onOtherDay,
        )
        ChoiceChip(
            text = stringResource(Res.string.tasks_form_mobile_no_date),
            selected = due == null,
            onSelectedChange = { onDue(null) },
            onlyOne = true,
        )
    }
}

@Composable
private fun dayName(
    date: LocalDate,
    today: LocalDate,
    tomorrow: LocalDate,
): String =
    when (date) {
        today -> stringResource(Res.string.tasks_form_mobile_today)
        tomorrow -> stringResource(Res.string.tasks_form_mobile_tomorrow)
        else -> shortDayAndMonth(date, today)
    }

/** The points a Parent gives the task. With some, a Child's task waits for approval, which the hint says. */
@Composable
private fun Points(
    fields: TaskFormFields,
    uiState: TaskFormUiState,
) {
    QuantityRow(
        label = stringResource(Res.string.tasks_form_points),
        icon = Res.drawable.ic_coins,
        state = fields.points,
        onLess = fields.steppedPoints(-1),
        onMore = fields.steppedPoints(1),
    )
    when {
        TaskFieldError.PointsNeedRewards in uiState.errors -> {
            PanelError(stringResource(Res.string.common_errors_points_need_rewards))
        }

        TaskFieldError.PointsInvalid in uiState.errors -> {
            PanelError(stringResource(Res.string.tasks_form_points_invalid))
        }

        uiState.draft.pointsValue != 0 -> {
            PanelHint(stringResource(Res.string.tasks_form_points_hint))
        }
    }
}

/** The fields of "Add more" that hold something, or were just added. */
@Composable
private fun SetExtras(
    fields: TaskFormFields,
    uiState: TaskFormUiState,
    viewModel: TaskFormViewModel,
) {
    val draft = uiState.draft
    draft.repeat?.let { repeat ->
        DetailRow(
            text = repeatSummaryText(repeat),
            icon = Res.drawable.ic_repeat,
            supporting = stringResource(Res.string.common_repeat_label),
            onClick = { fields.open(TaskPicker.Repeat) },
            modifier = Modifier.testTag("task-form-repeat"),
        )
    }
    if (fields.showsDescription()) {
        val label = stringResource(Res.string.tasks_form_description)
        PanelLabel(label)
        PanelTextField(
            state = fields.description,
            label = label,
            placeholder = stringResource(Res.string.tasks_form_mobile_add_description),
            maxLength = TASK_DESCRIPTION_MAX_LENGTH,
            focusOnOpen = fields.focused == TaskExtra.Description,
        )
    }
    if (fields.showsSteps(draft)) Steps(fields, draft, viewModel)
    if (fields.showsCategory(draft)) CategoryChips(fields, draft, viewModel)
    if (fields.showsPriority(draft)) {
        val names = TaskPriority.entries.associateWith { stringResource(priorityLabel(it)) }
        PanelLabel(stringResource(Res.string.tasks_form_priority))
        SegmentedControl(
            options = TaskPriority.entries,
            selected = draft.priority,
            onSelectedChange = { priority -> viewModel.onDraftChange { copy(priority = priority) } },
            optionLabel = { names.getValue(it) },
        )
    }
    if (fields.showsPrivate(uiState)) {
        OptionSwitchRow(
            text = stringResource(Res.string.tasks_form_private),
            icon = Res.drawable.ic_lock,
            checked = draft.private,
            onCheckedChange = { private -> viewModel.onDraftChange { copy(private = private) } },
            supporting = stringResource(Res.string.tasks_form_private_hint),
            modifier = Modifier.testTag("task-form-private"),
        )
    }
}

/** The steps to put in order by their handles, each opening on its own, and a line to type the next one on. */
@Composable
private fun Steps(
    fields: TaskFormFields,
    draft: TaskDraft,
    viewModel: TaskFormViewModel,
) {
    val count = draft.steps.size
    PanelLabel(stringResource(Res.string.tasks_form_steps), value = if (count > 0) count.toString() else null)
    ReorderableRows(
        items = draft.steps,
        key = { it.key },
        onMove = { step, to -> viewModel.onDraftChange { withStepMoved(step.key, to) } },
    ) { step, handle ->
        ScreenRow(
            title = step.text,
            lead = { Icon(icon = Res.drawable.ic_list_checks, contentDescription = null) },
            trailing = handle,
            onClick = { fields.open(TaskPicker.Step(step.key)) },
        )
    }
    if (draft.canAddStep) {
        val add = stringResource(Res.string.tasks_form_add_step)
        AddLineRow(
            state = fields.newStep,
            placeholder = add,
            addLabel = add,
            onAdd = { text ->
                viewModel.onDraftChange { withStepAdded(text) }
                true
            },
            maxLength = CHECKLIST_STEP_MAX_LENGTH,
            focusOnOpen = fields.focused == TaskExtra.Steps,
            modifier = Modifier.testTag("task-form-add-step"),
        )
    }
}

/** The categories, the one the form opened with first so it is in sight. */
@Composable
private fun CategoryChips(
    fields: TaskFormFields,
    draft: TaskDraft,
    viewModel: TaskFormViewModel,
) {
    PanelLabel(stringResource(Res.string.tasks_form_category))
    ChipRow {
        (listOf(fields.opened.category) + TaskCategory.entries).distinct().forEach { category ->
            ChoiceChip(
                text = stringResource(categoryName(category)),
                selected = category == draft.category,
                onSelectedChange = { viewModel.onDraftChange { copy(category = category) } },
                onlyOne = true,
            )
        }
    }
}

private class AddMoreChoice(
    val label: StringResource,
    val icon: DrawableResource,
    val offered: Boolean,
    val onAdd: () -> Unit,
)

/** What the form doesn't show yet; nothing once all of it does. */
@Composable
private fun AddMore(
    fields: TaskFormFields,
    uiState: TaskFormUiState,
    viewModel: TaskFormViewModel,
) {
    val draft = uiState.draft

    fun adds(
        extra: TaskExtra,
        label: StringResource,
        icon: DrawableResource,
        offered: Boolean,
    ) = AddMoreChoice(label, icon, offered) { fields.add(extra) }
    val choices =
        listOf(
            AddMoreChoice(Res.string.tasks_form_mobile_time, Res.drawable.ic_clock, draft.dueTime == null) {
                fields.open(TaskPicker.Due(withTime = true))
            },
            adds(TaskExtra.Steps, Res.string.tasks_form_steps, Res.drawable.ic_list_checks, !fields.showsSteps(draft)),
            AddMoreChoice(Res.string.common_repeat_label, Res.drawable.ic_repeat, draft.repeat == null) {
                fields.open(TaskPicker.Repeat)
            },
            adds(TaskExtra.Description, Res.string.tasks_form_description, Res.drawable.ic_file_text, !fields.showsDescription()),
            adds(TaskExtra.Category, Res.string.tasks_form_category, Res.drawable.ic_tag, !fields.showsCategory(draft)),
            adds(TaskExtra.Priority, Res.string.tasks_form_priority, Res.drawable.ic_flag, !fields.showsPriority(draft)),
            AddMoreChoice(Res.string.tasks_form_private, Res.drawable.ic_lock, uiState.isNew && !fields.showsPrivate(uiState)) {
                fields.add(TaskExtra.Private)
                viewModel.onDraftChange { copy(private = true) }
            },
        ).filter { it.offered }
    if (choices.isEmpty()) return
    PanelLabel(stringResource(Res.string.tasks_form_mobile_add_more))
    ChipGroup {
        choices.forEach { AddMoreChip(text = stringResource(it.label), icon = it.icon, onClick = it.onAdd) }
    }
}

private fun TaskFormFields.showsDescription(): Boolean = TaskExtra.Description in added || opened.description.isNotEmpty()

private fun TaskFormFields.showsSteps(draft: TaskDraft): Boolean =
    TaskExtra.Steps in added || opened.steps.isNotEmpty() || draft.steps.isNotEmpty()

private fun TaskFormFields.showsCategory(draft: TaskDraft): Boolean =
    TaskExtra.Category in added || opened.category != TaskCategory.Other || draft.category != TaskCategory.Other

private fun TaskFormFields.showsPriority(draft: TaskDraft): Boolean =
    TaskExtra.Priority in added || opened.priority != TaskPriority.Medium || draft.priority != TaskPriority.Medium

/** Only a new task can be made private; one shared stays so. */
private fun TaskFormFields.showsPrivate(uiState: TaskFormUiState): Boolean =
    uiState.isNew && (TaskExtra.Private in added || uiState.draft.private)

private fun priorityLabel(priority: TaskPriority): StringResource =
    when (priority) {
        TaskPriority.Low -> Res.string.tasks_priorities_low
        TaskPriority.Medium -> Res.string.tasks_priorities_medium
        TaskPriority.High -> Res.string.tasks_priorities_high
    }
