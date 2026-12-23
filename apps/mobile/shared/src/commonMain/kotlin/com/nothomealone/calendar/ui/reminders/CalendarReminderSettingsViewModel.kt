package com.nothomealone.calendar.ui.reminders

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The member's default calendar reminders, on their own screen and in Settings › Notifications (calendar 0011), as the web's
 * reminder-settings-section.tsx: for timed events and all-day events they take part in, and for every birthday
 * they see, each or none. A change shows at once and saves, as the switches around it do, going back with a
 * snackbar when the save fails. Reminders come as the server's push, so nothing is scheduled on the phone.
 */
class CalendarReminderSettingsViewModel(
    private val repository: CalendarRepository,
    offlineState: OfflineState,
    appScope: AppScope,
) : ViewModel() {
    // On the app's job, so leaving at once doesn't cancel a pick on its way, but on the screen's thread.
    private val writes: CoroutineScope = appScope + viewModelScope.coroutineContext.minusKey(Job)

    /** The settings as chosen but not yet saved, shown in place of the loaded ones. */
    private val chosen = MutableStateFlow<CalendarReminderSettings?>(null)
    private val noticeChannel = Channel<CalendarReminderSettingsNotice>(Channel.BUFFERED)

    // One save at a time, so the server keeps the member's last choice.
    private val saves = Mutex()

    /** What the section tells the member once, as a snackbar. */
    val notices: Flow<CalendarReminderSettingsNotice> = noticeChannel.receiveAsFlow()

    val settings: StateFlow<LoadState<CalendarReminderSettings>> =
        combine(repository.reminderSettings, chosen) { loaded, chosen ->
            if (chosen != null && loaded is LoadState.Content) loaded.copy(data = chosen) else loaded
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LoadState.Loading)

    val offline: StateFlow<Boolean> =
        offlineState.offline
            .map { it != null }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), false)

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshReminderSettings()

    /** How long before a timed event they take part in, or none. */
    fun onTimedChange(timed: ReminderChoice.Timed?) = save { it.copy(timed = timed) }

    /** Which day before an all-day event they take part in, and at what time, or none. */
    fun onAllDayChange(allDay: ReminderChoice.Day?) = save { it.copy(allDay = allDay) }

    /** Which day before every birthday they see, and at what time, or none. */
    fun onBirthdaysChange(birthdays: ReminderChoice.Day?) = save { it.copy(birthdays = birthdays) }

    private fun save(change: (CalendarReminderSettings) -> CalendarReminderSettings) {
        val shown = (settings.value as? LoadState.Content)?.data ?: return
        val next = change(shown)
        if (next == shown) return
        chosen.value = next
        writes.launch {
            val failed =
                try {
                    saves.withLock { repository.setReminderSettings(next) }
                    false
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    true
                }
            // Saved, the cache has the server's answer; failed, the settings go back. A later choice stays.
            chosen.update { if (it == next) null else it }
            if (failed) noticeChannel.send(CalendarReminderSettingsNotice.SaveFailed)
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** A snackbar about the default calendar reminders. */
sealed interface CalendarReminderSettingsNotice {
    /** The settings went back, as their save failed. */
    data object SaveFailed : CalendarReminderSettingsNotice
}
