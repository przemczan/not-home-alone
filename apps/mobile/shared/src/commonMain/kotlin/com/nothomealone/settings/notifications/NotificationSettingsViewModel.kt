package com.nothomealone.settings.notifications

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The member's notification settings: each switch shows its new state at once and
 * saves it, going back with a snackbar when the save fails (email that can't be turned on now also loads
 * the settings again, to show why); quiet hours save from their panel, which
 * closes with "Quiet hours saved." or stays open to say From and To can't be the same time.
 */
class NotificationSettingsViewModel(
    private val repository: NotificationSettingsRepository,
    offlineState: OfflineState,
) : ViewModel() {
    /** The channels switched but not yet saved, by type, shown in place of the loaded ones. */
    private val switched = MutableStateFlow<Map<String, Channels>>(emptyMap())
    private val quietHours = MutableStateFlow(QuietHoursProgress())
    private val noticeChannel = Channel<NotificationSettingsNotice>(Channel.BUFFERED)

    // One save at a time, so the server keeps the last switch of a type the member flicked twice.
    private val typeSaves = Mutex()

    /** What the screen tells the member once, as a snackbar; [NotificationSettingsNotice.QuietHoursSaved] also closes the panel. */
    val notices: Flow<NotificationSettingsNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<NotificationSettingsUiState> =
        combine(repository.settings, switched, quietHours, offlineState.offline) { settings, switched, quietHours, offline ->
            NotificationSettingsUiState(
                settings = settings.withChannels(switched),
                savingQuietHours = quietHours.saving,
                quietHoursSameTimes = quietHours.sameTimes,
                offline = offline != null,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), NotificationSettingsUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refresh()

    /** The "In the app" switch of [type], as shown. */
    fun onInAppChange(
        type: NotificationTypeSetting,
        inApp: Boolean,
    ) = switch(type.type, Channels(inApp = inApp, push = type.push, email = type.email))

    /** The "Push" switch of [type], as shown. */
    fun onPushChange(
        type: NotificationTypeSetting,
        push: Boolean,
    ) = switch(type.type, Channels(inApp = type.inApp, push = push, email = type.email))

    /** The "Email" switch of [type], as shown. */
    fun onEmailChange(
        type: NotificationTypeSetting,
        email: Boolean,
    ) = switch(type.type, Channels(inApp = type.inApp, push = type.push, email = email))

    /** "Save quiet hours": equal times are refused here already, as the server would. */
    fun onSaveQuietHours(chosen: QuietHours) {
        if (quietHours.value.saving) return
        if (chosen.from == chosen.to) {
            quietHours.update { it.copy(sameTimes = true) }
            return
        }
        quietHours.value = QuietHoursProgress(saving = true)
        viewModelScope.launch {
            try {
                repository.setQuietHours(chosen)
                noticeChannel.send(NotificationSettingsNotice.QuietHoursSaved)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                if (exception is ApiProblemException && exception.problem.type == VALIDATION_FAILED) {
                    quietHours.update { it.copy(sameTimes = true) }
                } else {
                    noticeChannel.send(NotificationSettingsNotice.QuietHoursSaveFailed)
                }
            } finally {
                quietHours.update { it.copy(saving = false) }
            }
        }
    }

    /** The times on the panel changed, or it closed: the same-times error goes until the next save. */
    fun onQuietHoursChanged() {
        quietHours.update { it.copy(sameTimes = false) }
    }

    private fun switch(
        type: String,
        channels: Channels,
    ) {
        switched.update { it + (type to channels) }
        viewModelScope.launch {
            val failure =
                try {
                    typeSaves.withLock { repository.setType(type, inApp = channels.inApp, push = channels.push, email = channels.email) }
                    null
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (exception: Exception) {
                    exception
                }
            // Saved, the cache has the server's answer; failed, the switch goes back. A later switch stays.
            switched.update { if (it[type] == channels) it - type else it }
            if (failure == null) return@launch
            val problem = (failure as? ApiProblemException)?.problem?.type
            if (problem == NOTIFICATION_EMAIL_UNAVAILABLE) {
                // Email stopped reaching the member since the settings loaded: loading them again shows why.
                noticeChannel.send(NotificationSettingsNotice.TypeEmailUnavailable)
                repository.refresh()
                return@launch
            }
            noticeChannel.send(NotificationSettingsNotice.TypeSaveFailed)
            // A type the member may no longer receive leaves the list.
            if (problem == NOTIFICATION_TYPE_NOT_FOUND) repository.refresh()
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
        const val VALIDATION_FAILED = "/problems/validation-failed"
        const val NOTIFICATION_TYPE_NOT_FOUND = "/problems/notification-type-not-found"
        const val NOTIFICATION_EMAIL_UNAVAILABLE = "/problems/notification-email-unavailable"
    }
}

/** A type's three switches. */
private data class Channels(
    val inApp: Boolean,
    val push: Boolean,
    val email: Boolean,
)

private data class QuietHoursProgress(
    val saving: Boolean = false,
    /** From and To are the same time: the error under them. */
    val sameTimes: Boolean = false,
)

private fun LoadState<NotificationSettings>.withChannels(switched: Map<String, Channels>): LoadState<NotificationSettings> {
    if (this !is LoadState.Content || switched.isEmpty()) return this
    val types =
        data.types.map { type ->
            switched[type.type]?.let { type.copy(inApp = it.inApp, push = it.push, email = it.email) } ?: type
        }
    return copy(data = data.copy(types = types))
}

data class NotificationSettingsUiState(
    /** The settings, each switch as the member last switched it. */
    val settings: LoadState<NotificationSettings> = LoadState.Loading,
    val savingQuietHours: Boolean = false,
    /** "From and To can't be the same time." under them. */
    val quietHoursSameTimes: Boolean = false,
    val offline: Boolean = false,
)

/** A snackbar on the notification settings. */
sealed interface NotificationSettingsNotice {
    /** A switch went back, as its save failed. */
    data object TypeSaveFailed : NotificationSettingsNotice

    /** The email switch went back, as email can't reach the member now; the settings load again. */
    data object TypeEmailUnavailable : NotificationSettingsNotice

    /** "Quiet hours saved.", as the panel closes. */
    data object QuietHoursSaved : NotificationSettingsNotice

    data object QuietHoursSaveFailed : NotificationSettingsNotice
}
