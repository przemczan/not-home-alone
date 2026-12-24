package com.nothomealone.calendar.ui.comments

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarCommentsSource
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.members.MembersRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn

/**
 * One occurrence's comments: the [CalendarCommentsSource] the shared thread reads, with the member's
 * [CalendarPermissions] kept as they are now for who may delete.
 */
class EventCommentsViewModel(
    eventId: String,
    occurrence: String?,
    repository: CalendarRepository,
    membersRepository: MembersRepository,
    permissions: Flow<CalendarPermissions>,
) : ViewModel() {
    val source: CalendarCommentsSource =
        CalendarCommentsSource(
            eventId = eventId,
            occurrence = occurrence,
            repository = repository,
            members = membersRepository,
            permissions = permissions.stateIn(viewModelScope, SharingStarted.Eagerly, CalendarPermissions.None),
        )
}
