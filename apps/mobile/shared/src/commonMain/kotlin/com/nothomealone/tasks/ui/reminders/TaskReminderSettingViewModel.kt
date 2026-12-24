package com.nothomealone.tasks.ui.reminders

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.data.TaskReminderSetting
import com.nothomealone.tasks.data.TasksRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.datetime.LocalTime

/**
 * The member's task reminder setting (tasks 0012). In Settings › Notifications a change shows at once and saves, as
 * the switches around it do, going back with a snackbar when the save fails; Tasks' own panel saves both parts
 * together with [onSave]. Reminders come as the server's push, so nothing is scheduled on the phone.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TaskReminderSettingViewModel(
    private val repository: TasksRepository,
) : ViewModel() {
    /** The setting as chosen but not yet saved, shown in place of the loaded one. */
    private val chosen = MutableStateFlow<TaskReminderSetting?>(null)
    private val noticeChannel = Channel<TaskReminderSettingNotice>(Channel.BUFFERED)

    /** Raised by "Try again": what is observed anew after an error loads again. */
    private val attempts = MutableStateFlow(0)
    private val panelSaves = MutableSharedFlow<Boolean>()
    private val panelSaving = MutableStateFlow(false)

    // One save at a time, so the server keeps the member's last choice.
    private val sending = Mutex()

    /** What the section tells the member once, as a snackbar. */
    val notices: Flow<TaskReminderSettingNotice> = noticeChannel.receiveAsFlow()

    val setting: StateFlow<LoadState<TaskReminderSetting>> =
        combine(attempts.flatMapLatest { repository.reminderSetting }, chosen) { loaded, chosen ->
            if (chosen != null && loaded is LoadState.Content) loaded.copy(data = chosen) else loaded
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LoadState.Loading)

    /** Whether [onSave] is on its way. */
    val saving: StateFlow<Boolean> = panelSaving

    /** How each [onSave] went: whether the server took it. One answered once the panel closed isn't kept for the next opening. */
    val saves: Flow<Boolean> = panelSaves.asSharedFlow()

    fun onTryAgain() = attempts.update { it + 1 }

    /** Saves both parts together, as the panel's button does. */
    fun onSave(setting: TaskReminderSetting) {
        if (panelSaving.value) return
        panelSaving.value = true
        viewModelScope.launch {
            val saved = send(setting)
            panelSaving.value = false
            panelSaves.emit(saved)
        }
    }

    /** The time a task with only a date reminds on its due day. */
    fun onDayTimeChange(dayTime: LocalTime) = save { it.copy(dayTime = dayTime) }

    /** How long before its due moment a timed task reminds, one of the choices. */
    fun onMinutesBeforeChange(minutesBefore: Int) = save { it.copy(minutesBefore = minutesBefore) }

    private fun save(change: (TaskReminderSetting) -> TaskReminderSetting) {
        val shown = (setting.value as? LoadState.Content)?.data ?: return
        val next = change(shown)
        if (next == shown) return
        chosen.value = next
        viewModelScope.launch {
            val saved = send(next)
            // Saved, the cache has the server's answer; failed, the setting goes back. A later choice stays.
            chosen.update { if (it == next) null else it }
            if (!saved) noticeChannel.send(TaskReminderSettingNotice.SaveFailed)
        }
    }

    /** Whether the server took [setting]. */
    private suspend fun send(setting: TaskReminderSetting): Boolean =
        try {
            sending.withLock { repository.setReminderSetting(setting) }
            true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** A snackbar about the reminder setting. */
sealed interface TaskReminderSettingNotice {
    /** The setting went back, as its save failed. */
    data object SaveFailed : TaskReminderSettingNotice
}
