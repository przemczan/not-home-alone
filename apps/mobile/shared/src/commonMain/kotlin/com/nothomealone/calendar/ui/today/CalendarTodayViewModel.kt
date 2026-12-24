package com.nothomealone.calendar.ui.today

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.view.CalendarToday
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.birthdayWeekFrom
import com.nothomealone.calendar.view.calendarTodayOf
import com.nothomealone.calendar.view.memberColoursOf
import com.nothomealone.calendar.view.nextBirthdayAfter
import com.nothomealone.calendar.view.todayEventsOf
import com.nothomealone.calendar.view.todayRangeOf
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.time.nowEachMinute
import com.nothomealone.time.todayIn
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/**
 * The calendar's part of Today: today's events in the phone's [zone], without birthdays, in the members' colours or
 * marked with their outside calendar, and the birthdays of the week from today. Its clock moves on each minute, so the
 * next event counts down and one that is over goes; at midnight it loads the new day's events and birthdays.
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
                    combine(membersRepository.members, repository.outsideCalendars, ::Pair),
                    permissions,
                    nowEachMinute(clock),
                ) { items, birthdays, (members, outsideCalendars), calendarPermissions, now ->
                    val known = (members as? LoadState.Content)?.data.orEmpty()
                    val colours = memberColoursOf(known)
                    val calendars = (outsideCalendars as? LoadState.Content)?.data.orEmpty()
                    CalendarTodayUiState(
                        now = wallClockIn(now, zone),
                        events = items.mapContent { todayEventsOf(it, today, zone, colours, calendars) },
                        birthdays = birthdays,
                        members = known.associateBy(Member::id),
                        memberId = calendarPermissions.memberId,
                    )
                }
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CalendarTodayUiState())

    /** "Try again" on Today: today's events and the week's birthdays. */
    suspend fun refresh() {
        val today = uiState.value.now?.date ?: return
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
    /** The wall clock of the phone's zone; null until the clock is read. */
    val now: LocalDateTime? = null,
    /** Today's events, those over included. */
    val events: LoadState<List<ViewEvent>> = LoadState.Loading,
    /** The birthdays of the week from today, by date. */
    val birthdays: LoadState<List<UpcomingBirthday>> = LoadState.Loading,
    /** Who takes part, by id, for the names, the avatars and the birthdays' photos. */
    val members: Map<String, Member> = emptyMap(),
    /** The signed-in member, whose own birthday opens their profile. */
    val memberId: String? = null,
) {
    private val failed: Boolean get() = events.lastLoadFailed || birthdays.lastLoadFailed

    /** Waiting for both, so one doesn't push the other down a moment later. */
    private val loading: Boolean
        get() = now == null || (!failed && (events is LoadState.Loading || birthdays is LoadState.Loading))

    /** What to show now, of what is loaded or still cached after a failed load; null while loading. */
    val shown: CalendarToday?
        get() = now?.takeUnless { loading }?.let { calendarTodayOf(events.loaded, birthdays.loaded, it) }

    /** The nearest birthday of the days after today, of those loaded. */
    val nextBirthday: UpcomingBirthday? get() = now?.let { nextBirthdayAfter(it.date, birthdays.loaded) }

    /** How the section stands on Today: a failed load of either wins, and it waits for both before it shows. */
    val sectionState: TodaySectionState
        get() =
            when {
                loading -> TodaySectionState.Loading
                failed -> TodaySectionState.Failed
                shown?.isEmpty != false -> TodaySectionState.Empty
                else -> TodaySectionState.Shown
            }
}

/** Whether the last load failed, with nothing loaded or over what was loaded before. */
private val LoadState<*>.lastLoadFailed: Boolean
    get() =
        when (this) {
            is LoadState.Content -> staleError != null
            is LoadState.Error -> true
            LoadState.Loading -> false
        }

private val <T> LoadState<List<T>>.loaded: List<T> get() = (this as? LoadState.Content)?.data.orEmpty()
