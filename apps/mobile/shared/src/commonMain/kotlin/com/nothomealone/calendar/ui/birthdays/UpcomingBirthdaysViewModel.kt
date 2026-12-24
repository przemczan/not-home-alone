package com.nothomealone.calendar.ui.birthdays

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.view.BirthdayMonth
import com.nothomealone.calendar.view.birthdayYearFrom
import com.nothomealone.calendar.view.birthdaysByMonth
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.states.OfflineState
import com.nothomealone.time.todayIn
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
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
 * Upcoming birthdays, as the web's birthdays-page.tsx: every birthday of the 12 months from today in the phone's
 * [zone], by month, with the members for their avatars. Today moves on at midnight, and the list with it.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class UpcomingBirthdaysViewModel(
    private val repository: CalendarRepository,
    membersRepository: MembersRepository,
    permissions: Flow<CalendarPermissions>,
    clock: Clock,
    val zone: TimeZone,
    offlineState: OfflineState,
) : ViewModel() {
    val uiState: StateFlow<UpcomingBirthdaysUiState> =
        todayIn(zone, clock)
            .flatMapLatest { today ->
                val range = birthdayYearFrom(today)
                combine(
                    repository.upcomingBirthdays(range.from, range.to),
                    membersRepository.members,
                    permissions,
                    offlineState.offline.map { it != null },
                    repository.reminderSettings.map { (it as? LoadState.Content)?.data },
                ) { birthdays, members, calendarPermissions, offline, reminders ->
                    UpcomingBirthdaysUiState(
                        today = today,
                        months = birthdays.mapContent(::birthdaysByMonth),
                        members = (members as? LoadState.Content)?.data.orEmpty().associateBy(Member::id),
                        permissions = calendarPermissions,
                        zone = zone,
                        offline = offline,
                        reminders = reminders,
                    )
                }
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), UpcomingBirthdaysUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() {
        val today = uiState.value.today ?: return
        val range = birthdayYearFrom(today)
        repository.refreshUpcomingBirthdays(range.from, range.to)
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class UpcomingBirthdaysUiState(
    /** Null until the clock is read. */
    val today: LocalDate? = null,
    val months: LoadState<List<BirthdayMonth>> = LoadState.Loading,
    /** The family's members by id, for the profile birthdays' avatars. */
    val members: Map<String, Member> = emptyMap(),
    /** Who looks: "Add birthday" needs edit, and the member's own birthday opens their profile. */
    val permissions: CalendarPermissions = CalendarPermissions.None,
    /** The zone the status line's times are in. */
    val zone: TimeZone = TimeZone.UTC,
    val offline: Boolean = false,
    /** The member's default reminders, for the options; null until they load. */
    val reminders: CalendarReminderSettings? = null,
) {
    val all: List<UpcomingBirthday> get() = (months as? LoadState.Content)?.data.orEmpty().flatMap { it.birthdays }

    /** Loaded, and there are none. */
    val none: Boolean get() = months is LoadState.Content && all.isEmpty()
}
