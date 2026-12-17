package com.nothomealone.calendar.ui.comments

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarCommentsSource
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.comments.CommentsScreen
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MembersRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * One occurrence's comments (design 10.6 › Comments, the thread of 9.6): the [CalendarCommentsSource] the shared
 * thread reads, with the member's [CalendarPermissions] kept as they are now for who may delete, and the event's
 * title for the top bar.
 */
class EventCommentsViewModel(
    eventId: String,
    occurrence: String?,
    repository: CalendarRepository,
    membersRepository: MembersRepository,
    permissions: Flow<CalendarPermissions>,
) : ViewModel() {
    private val event = repository.event(eventId, occurrence)

    val source: CalendarCommentsSource =
        CalendarCommentsSource(
            eventId = eventId,
            occurrence = occurrence,
            repository = repository,
            members = membersRepository,
            permissions = permissions.stateIn(viewModelScope, SharingStarted.Eagerly, CalendarPermissions.None),
            event = event,
        )

    /** The event's title; empty until it loads. */
    val title: StateFlow<String> =
        event
            .map { (it as? LoadState.Content)?.data?.title.orEmpty() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), "")

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** An event's comments at [occurrence], pushed over its sheet: "Comments" over the event's title, and the thread. */
@Composable
fun EventCommentsScreen(
    eventId: String,
    occurrence: String?,
    onBack: () -> Unit,
    viewModel: EventCommentsViewModel =
        koinViewModel(key = "event-comments-source-$eventId-${occurrence ?: "-"}") { parametersOf(eventId, occurrence) },
) {
    val title by viewModel.title.collectAsStateWithLifecycle()
    val comments: CommentsViewModel =
        koinViewModel(key = "event-comments-$eventId-${occurrence ?: "-"}") { parametersOf(viewModel.source) }
    CommentsScreen(title = title, viewModel = comments, onBack = onBack)
}
