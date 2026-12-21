package com.nothomealone.calendar.ui.today

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.birthdayWeekFrom
import com.nothomealone.calendar.view.memberColoursOf
import com.nothomealone.calendar.view.nearestBirthdays
import com.nothomealone.calendar.view.todayEventsOf
import com.nothomealone.calendar.view.todayRangeOf
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.time.todayIn
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/**
 * The calendar's card on Today (design 3.1): today's events in the phone's [zone], without birthdays, in the
 * members' colours, then the nearest birthdays of the week from today. Today moves on at midnight, and the card
 * loads the new day's events and birthdays.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class CalendarTodayViewModel(
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    permissions: Flow<CalendarPermissions>,
    clock: Clock,
    val zone: TimeZone,
) : ViewModel() {
    val uiState: StateFlow<CalendarTodayUiState> =
        todayIn(zone, clock)
            .flatMapLatest { today ->
                val week = birthdayWeekFrom(today)
                combine(
                    repository.occurrences(todayRangeOf(today, zone)),
                    repository.upcomingBirthdays(week.from, week.to),
                    membersRepository.members,
                    permissions,
                ) { items, birthdays, members, calendarPermissions ->
                    val known = (members as? LoadState.Content)?.data.orEmpty()
                    val colours = memberColoursOf(known)
                    CalendarTodayUiState(
                        today = today,
                        events = items.mapContent { todayEventsOf(it, today, zone, colours) },
                        birthdays = birthdays.mapContent(::nearestBirthdays),
                        members = known.associateBy(Member::id),
                        memberId = calendarPermissions.memberId,
                    )
                }
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CalendarTodayUiState())

    /** Whether the card has anything to show, as [CalendarTodayUiState.hasContent] says. */
    val hasContent: StateFlow<Boolean?> =
        uiState.map { it.hasContent }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), null)

    /** "Try again" on the card: today's events and the week's birthdays. */
    suspend fun refresh() {
        val today = uiState.value.today ?: return
        val week = birthdayWeekFrom(today)
        coroutineScope {
            launch { repository.refreshOccurrences(todayRangeOf(today, zone)) }
            launch { repository.refreshUpcomingBirthdays(week.from, week.to) }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class CalendarTodayUiState(
    /** Null until the clock is read. */
    val today: LocalDate? = null,
    val events: LoadState<List<ViewEvent>> = LoadState.Loading,
    /** The nearest birthdays of the week from today, at most [com.nothomealone.calendar.view.TODAY_BIRTHDAY_COUNT]. */
    val birthdays: LoadState<List<UpcomingBirthday>> = LoadState.Loading,
    /** Who takes part, by id, for the rows' names and the birthdays' avatars. */
    val members: Map<String, Member> = emptyMap(),
    /** The signed-in member, whose own birthday opens their profile. */
    val memberId: String? = null,
) {
    /**
     * Whether the card shows: with an event today or a birthday this week, or the error either couldn't load with;
     * false with neither, null while either is still loading.
     */
    val hasContent: Boolean?
        get() =
            when {
                events is LoadState.Error || birthdays is LoadState.Error -> true
                events is LoadState.Content && birthdays is LoadState.Content -> events.data.isNotEmpty() || birthdays.data.isNotEmpty()
                else -> null
            }
}
