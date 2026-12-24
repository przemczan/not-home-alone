package com.nothomealone.calendar.ui.outside

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.outsideEventFor
import com.nothomealone.calendar.view.viewEventsOf
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.datetime.TimeZone

/** An outside event to open, and the days it was shown among, which hold all that is known of it. */
data class OpenedOutsideEvent(
    val target: ViewTarget.OutsideEvent,
    val range: OccurrenceRange,
)

/** The outside event [opened], read from the days already loaded for the view it was tapped in: the server has no address for one. */
class OutsideEventViewModel(
    private val opened: OpenedOutsideEvent,
    private val repository: CalendarRepository,
) : ViewModel() {
    /** The event as it is now; null inside once its calendar no longer has it, or no longer shows. */
    val event: StateFlow<LoadState<ViewEvent?>> =
        combine(repository.occurrences(opened.range), repository.outsideCalendars) { items, calendars ->
            val known = (calendars as? LoadState.Content)?.data.orEmpty()
            items.mapContent { loaded ->
                val outside = loaded.filterIsInstance<CalendarItem.OutsideEvent>()
                outsideEventFor(
                    opened.target,
                    viewEventsOf(outside, TimeZone.of(opened.range.timeZone), colours = emptyMap(), outsideCalendars = known),
                )
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LoadState.Loading)

    /** "Try again". */
    suspend fun refresh() = repository.refreshOccurrences(opened.range)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}
