package com.nothomealone.calendar.ui.justsayit

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarParticipant
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.EventFormError
import com.nothomealone.calendar.data.EventFormException
import com.nothomealone.calendar.ui.components.draftWhenStatus
import com.nothomealone.calendar.ui.event.EventPicker
import com.nothomealone.calendar.ui.event.ParticipantChips
import com.nothomealone.calendar.ui.event.WhenFields
import com.nothomealone.calendar.ui.event.endsPanel
import com.nothomealone.calendar.ui.event.startsPanel
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.EventDraftProblem
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.hasChangesFrom
import com.nothomealone.calendar.view.newEventDraft
import com.nothomealone.calendar.view.newEventOf
import com.nothomealone.calendar.view.problems
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.calendar.view.withParticipant
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.members.namesakesOf
import com.nothomealone.modules.SuggestedChoice
import com.nothomealone.modules.SuggestedLook
import com.nothomealone.modules.SuggestedPerson
import com.nothomealone.modules.SuggestedThing
import com.nothomealone.modules.Suggestion
import com.nothomealone.modules.SuggestionSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_form_ends_before_start
import com.nothomealone.resources.calendar_form_needs_title
import com.nothomealone.resources.calendar_form_panel_title
import com.nothomealone.resources.calendar_form_participant_not_allowed
import com.nothomealone.resources.calendar_form_save_failed
import com.nothomealone.resources.common_just_say_it_fields_who
import com.nothomealone.resources.common_just_say_it_kinds_event
import com.nothomealone.resources.common_just_say_it_not_allowed_person
import com.nothomealone.resources.common_just_say_it_people_failed
import com.nothomealone.resources.common_just_say_it_refused_no_answer
import com.nothomealone.resources.common_just_say_it_unclear_person
import com.nothomealone.resources.common_just_say_it_unknown_person
import com.nothomealone.resources.common_just_say_it_who_takes_part
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.mobile_just_say_it_choose_taking_part
import com.nothomealone.resources.mobile_just_say_it_keep_changes
import com.nothomealone.time.familyTimeZoneOf
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelTitle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock

/** The calendar's part of "Just say it": an event, with the members the sentence names taking part. */
internal class EventSuggestionSlot(
    private val repository: CalendarRepository,
    private val members: MembersRepository,
    /** The family's zone now, by its IANA name. */
    private val familyZone: () -> String,
    private val clock: Clock,
) : SuggestionSlot {
    override fun suggestedOf(suggestion: Suggestion): SuggestedThing? =
        (suggestion as? Suggestion.Event)?.let {
            SuggestedEvent(it.people, suggestedDraft(it, clock, familyZone()), repository, members, clock)
        }
}

/** [event] as the form would hold it. A timed one keeps its own zone, as its times are on that zone's wall clock. */
private fun suggestedDraft(
    event: Suggestion.Event,
    clock: Clock,
    familyZone: String,
): EventDraft {
    val draft =
        when (val time = event.time) {
            is Suggestion.EventTime.AllDay -> {
                newEventDraft(clock.now(), familyZone, NewEventStart.AllDay(time.firstDay)).copy(endDate = time.lastDay)
            }

            is Suggestion.EventTime.Timed -> {
                newEventDraft(clock.now(), time.timeZone ?: familyZone, NewEventStart.At(time.start))
                    .copy(endDate = time.end.date, endTime = time.end.time)
            }
        }
    return draft.copy(title = event.title, place = event.place, participantIds = event.people.mapNotNull { it.memberId }.distinct())
}

/** Who may take part, and the family's members, whose names say why someone named isn't among them. */
private class People(
    val participants: LoadState<List<CalendarParticipant>>,
    val members: LoadState<List<Member>>,
) {
    /** Null until loaded. */
    val mayTakePart: List<CalendarParticipant>? get() = (participants as? LoadState.Content)?.data

    val family: List<Member>? get() = (members as? LoadState.Content)?.data?.filterNot { it.state == MemberState.Removed }

    fun participant(memberId: String?): CalendarParticipant? = mayTakePart?.find { it.memberId == memberId }

    /** [memberIds] without those known not to take part. */
    fun allowedOf(memberIds: List<String>): List<String> =
        if (mayTakePart == null) memberIds else memberIds.filter { participant(it) != null }

    companion object {
        val Loading = People(LoadState.Loading, LoadState.Loading)
    }
}

/** What the member changes in the panel. It lives outside the panel's content, which a picker replaces for a while. */
@Stable
private class EventChanges(
    val opened: EventDraft,
) {
    val title = TextFieldState(opened.title)
    val scroll = ScrollState(0)
    private var untitled: EventDraft by mutableStateOf(opened)
    var picker: EventPicker? by mutableStateOf(null)

    /** Whether the member tried to keep it, after which a missing title shows, as in the form. */
    var submitted by mutableStateOf(false)

    val draft: EventDraft get() = untitled.copy(title = title.text.toString())

    fun change(change: EventDraft.() -> EventDraft) {
        untitled = untitled.change()
    }

    fun set(change: EventDraft.() -> EventDraft) {
        change(change)
        picker = null
    }
}

@Stable
private class SuggestedEvent(
    private val named: List<SuggestedPerson>,
    suggested: EventDraft,
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    private val clock: Clock,
) : SuggestedThing {
    override val kind: StringResource = Res.string.common_just_say_it_kinds_event
    override val icon: DrawableResource = Res.drawable.ic_calendar

    private var draft by mutableStateOf(suggested)

    /** Whether the member said who takes part, whoever the sentence named. */
    private var peopleChosen by mutableStateOf(false)
    private var failure: String? by mutableStateOf(null)

    private val people: Flow<People> = combine(repository.participants, membersRepository.members, ::People)

    override val title: String get() = draft.title

    private val today: LocalDate get() = wallClockIn(clock.now(), familyTimeZoneOf(draft.timeZone)).date

    @Composable
    override fun look(): SuggestedLook {
        val people by people.collectAsStateWithLifecycle(People.Loading)
        val names = people.allowedOf(draft.participantIds).mapNotNull { firstNameOf(it, people) }
        return SuggestedLook(
            supporting =
                listOf(draftWhenStatus(draft, today.year), draft.place.trim(), names.joinToString(", "))
                    .filter(String::isNotEmpty)
                    .joinToString(" · "),
            choice =
                peopleToChoose(people).takeIf { it.isNotEmpty() }?.let { unclear ->
                    SuggestedChoice(
                        question = questionAbout(unclear, people),
                        action = stringResource(Res.string.mobile_just_say_it_choose_taking_part),
                        icon = Res.drawable.ic_user,
                    )
                },
            failure = failure,
        )
    }

    /** As the calendar names them; as the sentence does until the people load. */
    private fun firstNameOf(
        memberId: String,
        people: People,
    ): String? = (people.participant(memberId)?.displayName ?: named.find { it.memberId == memberId }?.name)?.let(::greetingName)

    /** Those named whom the member must choose somebody for, or nobody; one choice settles them all. */
    private fun peopleToChoose(people: People): List<SuggestedPerson> =
        if (peopleChosen) {
            emptyList()
        } else {
            named.filter { person ->
                person.memberId == null || (people.mayTakePart != null && people.participant(person.memberId) == null)
            }
        }

    @Composable
    private fun questionAbout(
        unclear: List<SuggestedPerson>,
        people: People,
    ): String {
        val whys = unclear.mapNotNull { person -> whyToChoose(person, people)?.let { stringResource(it, person.name) } }
        return (whys + stringResource(Res.string.common_just_say_it_who_takes_part)).joinToString(" ")
    }

    /** Why [person] doesn't stand for one who may take part; null until the people it takes to know that load. */
    private fun whyToChoose(
        person: SuggestedPerson,
        people: People,
    ): StringResource? {
        if (person.memberId != null) return Res.string.common_just_say_it_not_allowed_person
        val namesakes = people.family?.namesakesOf(person.name) ?: return null
        val mayTakePart = people.mayTakePart ?: return null
        return when {
            namesakes.size > 1 -> Res.string.common_just_say_it_unclear_person
            namesakes.any { member -> mayTakePart.none { it.memberId == member.id } } -> Res.string.common_just_say_it_not_allowed_person
            else -> Res.string.common_just_say_it_unknown_person
        }
    }

    @Composable
    override fun panel(
        choosing: Boolean,
        onClose: () -> Unit,
    ): DockPanel {
        val changes = remember(choosing) { EventChanges(draft) }
        val people by people.collectAsStateWithLifecycle(People.Loading)
        val closePicker = { changes.picker = null }
        when (changes.picker) {
            EventPicker.Starts -> return startsPanel(changes.draft, today, onSet = changes::set, onClose = closePicker)
            EventPicker.Ends -> return endsPanel(changes.draft, today, onSet = changes::set, onClose = closePicker)
            else -> Unit
        }
        val whoTakesPart = stringResource(Res.string.common_just_say_it_who_takes_part)
        val shownPeople = people
        return DockPanel(
            key = if (choosing) "just-say-it-taking-part" else "just-say-it-event",
            title = if (choosing) whoTakesPart else changes.opened.title,
            onClose = onClose,
            hasUnsavedChanges = changes.draft.hasChangesFrom(changes.opened),
            scroll = changes.scroll,
            row = {
                DockButtonRow(
                    text = stringResource(Res.string.mobile_just_say_it_keep_changes),
                    onClick = { if (keep(changes, choosing, shownPeople)) onClose() },
                    // Nobody is a choice too, but not one made before there was anybody to choose.
                    enabled = !choosing || shownPeople.mayTakePart != null,
                )
            },
        ) {
            if (choosing) PanelTitle(whoTakesPart, supporting = changes.opened.title) else NameAndTime(changes)
            Who(changes, shownPeople)
        }
    }

    @Composable
    private fun NameAndTime(changes: EventChanges) {
        val problems = changes.draft.problems()
        PanelNameField(
            state = changes.title,
            placeholder = stringResource(Res.string.calendar_form_panel_title),
            maxLength = EVENT_TITLE_MAX_LENGTH,
            modifier = Modifier.testTag("event-form-title"),
        )
        if (changes.submitted && EventDraftProblem.NeedsTitle in problems) {
            PanelError(stringResource(Res.string.calendar_form_needs_title))
        }
        WhenFields(
            draft = changes.draft,
            today = today,
            endsBeforeStart = EventDraftProblem.EndsBeforeStart in problems,
            onOpen = { changes.picker = it },
            onDraftChange = changes::change,
        )
        PanelLabel(stringResource(Res.string.common_just_say_it_fields_who))
    }

    @Composable
    private fun Who(
        changes: EventChanges,
        people: People,
    ) {
        ParticipantChips(
            participants = people.mayTakePart.orEmpty(),
            members = people.family.orEmpty(),
            chosenIds = changes.draft.participantIds,
            onChosenChange = { memberId, chosen -> changes.change { withParticipant(memberId, chosen) } },
        )
        if (people.participants is LoadState.Error) PanelError(stringResource(Res.string.common_just_say_it_people_failed))
    }

    /** Takes [changes] over; false while something in them must be put right, which the panel then shows. */
    private fun keep(
        changes: EventChanges,
        choosing: Boolean,
        people: People,
    ): Boolean {
        changes.submitted = true
        val changed = changes.draft
        if (changed.problems().isNotEmpty()) return false
        if (choosing || changed.participantIds != changes.opened.participantIds) {
            peopleChosen = true
            // Those who may not take part have no chip to take them off by.
            draft = changed.copy(participantIds = people.allowedOf(changed.participantIds))
        } else {
            draft = changed
        }
        failure = null
        return true
    }

    override suspend fun add(): Boolean {
        failure = null
        // The look asks who takes part by itself.
        if (peopleToChoose(people.first { it.participants !is LoadState.Loading }).isNotEmpty()) return false
        return try {
            repository.createEvent(newEventOf(draft))
            true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (exception: Exception) {
            failure = getString(refusalText(exception))
            false
        }
    }
}

/** Why the event wasn't added. Making one twice makes two, so without an answer the member looks before trying again. */
private fun refusalText(exception: Exception): StringResource =
    when (exception) {
        is EventFormException -> {
            when (exception.error) {
                EventFormError.EndsBeforeStart -> Res.string.calendar_form_ends_before_start

                EventFormError.ParticipantNotAllowed -> Res.string.calendar_form_participant_not_allowed

                // Of a repeat, a birthday and a picked place, which a suggestion has none of.
                else -> Res.string.calendar_form_save_failed
            }
        }

        is ApiProblemException -> {
            Res.string.calendar_form_save_failed
        }

        else -> {
            Res.string.common_just_say_it_refused_no_answer
        }
    }
