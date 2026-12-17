package com.nothomealone.calendar.ui.today

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.ui.todayIn
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.memberColoursOf
import com.nothomealone.calendar.view.todayEventsOf
import com.nothomealone.calendar.view.todayRangeOf
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/**
 * The calendar's card on Today (design 3.1): today's events in the phone's [zone], without birthdays, in the
 * members' colours. Today moves on at midnight, and the card loads the new day's events.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class CalendarTodayViewModel(
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    clock: Clock,
    val zone: TimeZone,
) : ViewModel() {
    val uiState: StateFlow<CalendarTodayUiState> =
        todayIn(zone, clock)
            .flatMapLatest { today ->
                combine(repository.occurrences(todayRangeOf(today, zone)), membersRepository.members) { items, members ->
                    val known = (members as? LoadState.Content)?.data.orEmpty()
                    val colours = memberColoursOf(known)
                    CalendarTodayUiState(
                        today = today,
                        events = items.mapContent { todayEventsOf(it, today, zone, colours) },
                        members = known.associateBy(Member::id),
                    )
                }
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CalendarTodayUiState())

    /** "Try again" on the card. */
    suspend fun refresh() {
        val today = uiState.value.today ?: return
        repository.refreshOccurrences(todayRangeOf(today, zone))
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class CalendarTodayUiState(
    /** Null until the clock is read. */
    val today: LocalDate? = null,
    val events: LoadState<List<ViewEvent>> = LoadState.Loading,
    /** Who takes part, by id, for the rows' names. */
    val members: Map<String, Member> = emptyMap(),
)
