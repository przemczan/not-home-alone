package com.nothomealone.tasks.ui.justsayit

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.members.namesakesOf
import com.nothomealone.modules.SuggestedChoice
import com.nothomealone.modules.SuggestedLook
import com.nothomealone.modules.SuggestedPerson
import com.nothomealone.modules.SuggestedThing
import com.nothomealone.modules.Suggestion
import com.nothomealone.modules.SuggestionSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_points_need_rewards
import com.nothomealone.resources.common_just_say_it_due
import com.nothomealone.resources.common_just_say_it_fields_title
import com.nothomealone.resources.common_just_say_it_fields_who
import com.nothomealone.resources.common_just_say_it_for_anyone
import com.nothomealone.resources.common_just_say_it_for_name
import com.nothomealone.resources.common_just_say_it_for_you
import com.nothomealone.resources.common_just_say_it_kinds_task
import com.nothomealone.resources.common_just_say_it_not_allowed_person
import com.nothomealone.resources.common_just_say_it_people_failed
import com.nothomealone.resources.common_just_say_it_refused_no_answer
import com.nothomealone.resources.common_just_say_it_unclear_person
import com.nothomealone.resources.common_just_say_it_unknown_person
import com.nothomealone.resources.common_just_say_it_who_is_it_for
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.mobile_just_say_it_choose_who
import com.nothomealone.resources.mobile_just_say_it_give_to
import com.nothomealone.resources.mobile_just_say_it_keep_changes
import com.nothomealone.resources.tasks_form_assignee_not_allowed
import com.nothomealone.resources.tasks_form_mobile_due
import com.nothomealone.resources.tasks_form_mobile_time
import com.nothomealone.resources.tasks_form_save_failed
import com.nothomealone.tasks.data.TASK_TITLE_MAX_LENGTH
import com.nothomealone.tasks.data.TaskAssignee
import com.nothomealone.tasks.data.TaskFormError
import com.nothomealone.tasks.data.TaskFormException
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.ui.form.AssigneeChoiceChips
import com.nothomealone.tasks.ui.form.DueChips
import com.nothomealone.tasks.ui.form.TaskDraft
import com.nothomealone.tasks.ui.form.newTaskDraft
import com.nothomealone.tasks.ui.form.newTaskOf
import com.nothomealone.tasks.ui.form.nextHourAfter
import com.nothomealone.tasks.ui.shortDayText
import com.nothomealone.text.resolve
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ValueRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.dateTimePanel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock

/** Tasks' part of "Just say it": a task for a member or for anyone. */
internal class TaskSuggestionSlot(
    private val repository: TasksRepository,
    private val membersRepository: MembersRepository,
    private val viewer: Flow<TaskViewer>,
    private val familyZone: Flow<TimeZone>,
    private val clock: Clock,
) : SuggestionSlot {
    override fun suggestedOf(suggestion: Suggestion): SuggestedThing? =
        (suggestion as? Suggestion.Task)?.let { task ->
            val people =
                combine(repository.assignees, membersRepository.members, viewer) { assignees, members, taskViewer ->
                    People(assignees, (members as? LoadState.Content)?.data.orEmpty(), taskViewer.memberId)
                }
            SuggestedTask(task, repository, people, familyZone.map { clock.now().toLocalDateTime(it) })
        }
}

/** Whom the task may be given to, the family's members and the signed-in one, as far as they are loaded. */
private class People(
    val assignees: LoadState<List<TaskAssignee>>,
    val members: List<Member>,
    val memberId: String?,
) {
    val choices: List<TaskAssignee> get() = (assignees as? LoadState.Content)?.data.orEmpty()

    fun nameOf(assigneeId: String): String? =
        (members.firstOrNull { it.id == assigneeId }?.displayName ?: choices.firstOrNull { it.memberId == assigneeId }?.displayName)
            ?.let(::greetingName)

    /** Why [person] doesn't stand for one who may be given the task; null until the people it takes to know that load. */
    fun whyToChoose(person: SuggestedPerson): StringResource? {
        if (person.memberId != null) return Res.string.common_just_say_it_not_allowed_person
        if (members.isEmpty() || assignees !is LoadState.Content) return null
        val namesakes = members.namesakesOf(person.name)
        return when {
            namesakes.size > 1 -> Res.string.common_just_say_it_unclear_person
            namesakes.any { member -> choices.none { it.memberId == member.id } } -> Res.string.common_just_say_it_not_allowed_person
            else -> Res.string.common_just_say_it_unknown_person
        }
    }
}

/** Who the member picked in a panel; a null [memberId] is Anyone, which no pick at all isn't. */
private class Pick(
    val memberId: String?,
)

/** The task as the change panel holds it until its changes are kept. */
@Stable
private class TaskCopy(
    val opened: TaskDraft,
) {
    val title = TextFieldState(opened.title)
    var due by mutableStateOf(opened.dueDate to opened.dueTime)
    var pick: Pick? by mutableStateOf(null)
    var pickingDue by mutableStateOf(false)

    val draft: TaskDraft
        get() {
            val typed = opened.copy(title = title.text.toString(), dueDate = due.first, dueTime = due.second)
            return pick?.let { typed.copy(assigneeId = it.memberId) } ?: typed
        }

    /** Picking the one who is there already is a change too while somebody still had to be chosen. */
    fun changed(mustChoose: Boolean): Boolean = draft != opened || (mustChoose && pick != null)
}

@Stable
private class SuggestedTask(
    private val suggestion: Suggestion.Task,
    private val repository: TasksRepository,
    private val people: Flow<People>,
    private val familyNow: Flow<LocalDateTime>,
) : SuggestedThing {
    override val kind: StringResource = Res.string.common_just_say_it_kinds_task
    override val icon: DrawableResource = Res.drawable.ic_square_check

    private var draft by mutableStateOf(
        newTaskDraft().copy(
            title = suggestion.title,
            dueDate = suggestion.dueDate,
            dueTime = suggestion.dueTime,
            assigneeId = suggestion.person?.memberId,
        ),
    )

    /** Whether the member said who it is for, which settles whatever the sentence left open. */
    private var personPicked by mutableStateOf(false)
    private var failure: StringResource? by mutableStateOf(null)

    override val title: String get() = draft.title

    /** A named person nobody can be told from, or who may not be given tasks, is for the member to replace. */
    private fun mustChoose(assignees: LoadState<List<TaskAssignee>>?): Boolean {
        val person = suggestion.person ?: return false
        if (personPicked) return false
        val memberId = person.memberId ?: return true
        return assignees is LoadState.Content && assignees.data.none { it.memberId == memberId }
    }

    @Composable
    override fun look(): SuggestedLook {
        val known by people.collectAsStateWithLifecycle(null)
        val mustChoose = mustChoose(known?.assignees)
        val forWhom = if (mustChoose) null else forWhomText(known)
        return SuggestedLook(
            supporting = listOfNotNull(forWhom, dueText()).joinToString(" · ").ifEmpty { null },
            choice =
                SuggestedChoice(
                    question = questionText(known),
                    action = stringResource(Res.string.mobile_just_say_it_choose_who),
                    icon = Res.drawable.ic_user,
                ).takeIf { mustChoose },
            failure = failure?.let { stringResource(it) },
        )
    }

    @Composable
    private fun forWhomText(known: People?): String? {
        val assigneeId = draft.assigneeId ?: return stringResource(Res.string.common_just_say_it_for_anyone)
        if (assigneeId == known?.memberId) return stringResource(Res.string.common_just_say_it_for_you)
        return known?.nameOf(assigneeId)?.let { stringResource(Res.string.common_just_say_it_for_name, it) }
    }

    @Composable
    private fun dueText(): String? {
        val now by familyNow.collectAsStateWithLifecycle(null)
        val date = draft.dueDate ?: return null
        val today = now?.date ?: return null
        val day = shortDayText(date, today).resolve()
        val moment = draft.dueTime?.let { "$day, ${clockText(it)}" } ?: day
        return stringResource(Res.string.common_just_say_it_due, moment)
    }

    @Composable
    private fun questionText(known: People?): String {
        val person = suggestion.person ?: return ""
        val whoIsItFor = stringResource(Res.string.common_just_say_it_who_is_it_for)
        val why = known?.whyToChoose(person) ?: return whoIsItFor
        return "${stringResource(why, person.name)} $whoIsItFor"
    }

    @Composable
    override fun panel(
        choosing: Boolean,
        onClose: () -> Unit,
    ): DockPanel = if (choosing) personPanel(onClose) else changePanel(onClose)

    @Composable
    private fun personPanel(onClose: () -> Unit): DockPanel {
        val known by people.collectAsStateWithLifecycle(null)
        var pick by remember { mutableStateOf<Pick?>(null) }
        val title = stringResource(Res.string.common_just_say_it_who_is_it_for)
        val name = pick?.memberId?.let { known?.nameOf(it) }
        return DockPanel(
            key = "just-say-it-person",
            title = title,
            onClose = onClose,
            hasUnsavedChanges = pick != null,
            row = {
                DockButtonRow(
                    text =
                        name?.let { stringResource(Res.string.mobile_just_say_it_give_to, it) }
                            ?: stringResource(Res.string.mobile_just_say_it_keep_changes),
                    onClick = { pick?.let { keep(draft.copy(assigneeId = it.memberId), picked = true, onClose) } },
                    enabled = pick != null,
                )
            },
        ) {
            PanelTitle(title, supporting = draft.title)
            PersonChips(known, isChosen = { id -> pick?.let { it.memberId == id } == true }, onChoose = { pick = Pick(it) })
        }
    }

    @Composable
    private fun changePanel(onClose: () -> Unit): DockPanel {
        val copy = remember { TaskCopy(draft) }
        // Collected while the picker is over the form too, so both are there at once when it closes.
        val known by people.collectAsStateWithLifecycle(null)
        val now by familyNow.collectAsStateWithLifecycle(null)
        now?.takeIf { copy.pickingDue }?.let { return duePanel(copy, it) }
        val mustChoose = mustChoose(known?.assignees)
        val complete = copy.draft.title.isNotBlank() && (!mustChoose || copy.pick != null)

        fun keepCopy() {
            if (complete) keep(copy.draft.copy(title = copy.draft.title.trim()), picked = copy.pick != null, onClose)
        }
        return DockPanel(
            key = "just-say-it-task",
            title = draft.title,
            onClose = onClose,
            hasUnsavedChanges = copy.changed(mustChoose),
            row = {
                DockButtonRow(
                    text = stringResource(Res.string.mobile_just_say_it_keep_changes),
                    onClick = ::keepCopy,
                    enabled = complete,
                )
            },
        ) {
            PanelNameField(
                state = copy.title,
                placeholder = stringResource(Res.string.common_just_say_it_fields_title),
                maxLength = TASK_TITLE_MAX_LENGTH,
                onDone = ::keepCopy,
            )
            PanelLabel(stringResource(Res.string.common_just_say_it_fields_who))
            val assigneeId = copy.draft.assigneeId
            val nobodyChosen = mustChoose && copy.pick == null
            PersonChips(known, isChosen = { !nobodyChosen && it == assigneeId }, onChoose = { copy.pick = Pick(it) })
            now?.let { DueFields(copy, it) }
        }
    }

    private fun keep(
        changed: TaskDraft,
        picked: Boolean,
        onClose: () -> Unit,
    ) {
        draft = changed
        if (picked) personPicked = true
        failure = null
        onClose()
    }

    @Composable
    private fun PersonChips(
        known: People?,
        isChosen: (String?) -> Boolean,
        onChoose: (String?) -> Unit,
    ) {
        AssigneeChoiceChips(known?.choices.orEmpty(), known?.members.orEmpty(), isChosen, onChoose)
        if (known?.assignees is LoadState.Error) PanelError(stringResource(Res.string.common_just_say_it_people_failed))
    }

    /** The due day as the form asks for it, which also takes a wrong one away, and its time when there is one. */
    @Composable
    private fun DueFields(
        copy: TaskCopy,
        now: LocalDateTime,
    ) {
        val (date, time) = copy.due
        DueChips(
            openedWith = copy.opened.dueDate,
            due = date,
            today = now.date,
            onDue = { day -> copy.due = day to time.takeIf { day != null } },
            onOtherDay = { copy.pickingDue = true },
        )
        if (time != null) {
            ValueRow(
                label = stringResource(Res.string.tasks_form_mobile_time),
                icon = Res.drawable.ic_clock,
                values = listOf(clockText(time)),
                onClick = { copy.pickingDue = true },
            )
        }
    }

    /** The date and time picker over the change panel, which closing it returns to. */
    @Composable
    private fun duePanel(
        copy: TaskCopy,
        now: LocalDateTime,
    ): DockPanel {
        val (date, time) = copy.due
        return dateTimePanel(
            key = "just-say-it-due",
            title = stringResource(Res.string.tasks_form_mobile_due),
            date = date ?: now.date,
            time = time,
            today = now.date,
            onSet = { day, clockTime ->
                copy.due = day to clockTime
                copy.pickingDue = false
            },
            onClose = { copy.pickingDue = false },
            timeFrom = nextHourAfter(now.time),
        )
    }

    override suspend fun add(): Boolean {
        failure = null
        return try {
            // The server's list says whether the person named may be given it, so it is waited for.
            val unsettled =
                suggestion.person != null &&
                    !personPicked &&
                    mustChoose(repository.assignees.first { it !is LoadState.Loading })
            if (!unsettled) repository.createTask(newTaskOf(draft))
            !unsettled
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (exception: Exception) {
            failure = failureText(exception)
            false
        }
    }

    /** Without an answer the task may have been made all the same, and making one again would make a second. */
    private fun failureText(exception: Exception): StringResource =
        when {
            exception is TaskFormException -> {
                when (exception.error) {
                    TaskFormError.AssigneeNotAllowed -> Res.string.tasks_form_assignee_not_allowed
                    TaskFormError.PointsNeedRewards -> Res.string.common_errors_points_need_rewards
                }
            }

            exception is ApiProblemException -> {
                Res.string.tasks_form_save_failed
            }

            else -> {
                Res.string.common_just_say_it_refused_no_answer
            }
        }
}
