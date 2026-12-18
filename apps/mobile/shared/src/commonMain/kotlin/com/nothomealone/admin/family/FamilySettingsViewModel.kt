package com.nothomealone.admin.family

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.data.AdminRefusal
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.FAMILY_NAME_MAX_LENGTH
import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.data.toAdminRefusal
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.confirm.RecentSignInResult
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

/**
 * Settings › Family (design 14.7): the family's name and time zone, as saved, with the member's edits over
 * them until "Save changes" saves both at once after a recent sign-in (13.6). A field not edited follows the
 * saved value, so a change made elsewhere shows. Saved, the edits are forgotten and a snackbar says so; a
 * sign-in the member didn't confirm leaves the edits as they were.
 */
class FamilySettingsViewModel(
    private val repository: AdminRepository,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<FamilySettingsNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<FamilySettingsNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<FamilySettingsUiState> =
        combine(repository.familySettings, local) { settings, local ->
            val saved = (settings as? LoadState.Content)?.data
            FamilySettingsUiState(
                settings = settings,
                name = local.name ?: saved?.name.orEmpty(),
                timeZone = local.timeZone ?: saved?.timeZone.orEmpty(),
                saving = local.saving,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), FamilySettingsUiState())

    /** "Try again". */
    suspend fun refresh() = repository.refreshFamilySettings()

    fun onNameChange(name: String) {
        local.update { if (it.saving) it else it.copy(name = name) }
    }

    fun onTimeZoneChosen(timeZone: String) {
        local.update { if (it.saving) it else it.copy(timeZone = timeZone) }
    }

    /** "Save changes": both values at once, unless the name is too long. */
    fun onSave() {
        val state = uiState.value
        if (!state.canSave || state.nameTooLong) return
        val settings = FamilySettings(name = state.name.trim().ifEmpty { null }, timeZone = state.timeZone)
        local.update { it.copy(saving = true) }
        viewModelScope.launch {
            try {
                when (repository.changeFamilySettings(settings)) {
                    is RecentSignInResult.Done -> {
                        local.update { LocalState() }
                        noticeChannel.send(FamilySettingsNotice.Saved)
                    }

                    RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val notice =
                    when ((exception as? ApiProblemException)?.toAdminRefusal()) {
                        AdminRefusal.Forbidden -> FamilySettingsNotice.Forbidden
                        AdminRefusal.Invalid -> FamilySettingsNotice.Invalid
                        else -> FamilySettingsNotice.Failed(exception)
                    }
                noticeChannel.send(notice)
            } finally {
                local.update { it.copy(saving = false) }
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The member's edits, null for a field that follows the saved value. */
private data class LocalState(
    val name: String? = null,
    val timeZone: String? = null,
    val saving: Boolean = false,
)

data class FamilySettingsUiState(
    val settings: LoadState<FamilySettings> = LoadState.Loading,
    /** The name in the field, as typed. */
    val name: String = "",
    /** The IANA zone chosen. */
    val timeZone: String = "",
    val saving: Boolean = false,
) {
    private val saved: FamilySettings? get() = (settings as? LoadState.Content)?.data

    /** "Use at most 60 characters." under the field. */
    val nameTooLong: Boolean get() = name.trim().length > FAMILY_NAME_MAX_LENGTH

    /** Something differs from what is saved. */
    val changed: Boolean
        get() {
            val saved = saved ?: return false
            return name.trim() != saved.name.orEmpty().trim() || timeZone != saved.timeZone
        }

    /** "Save changes" is enabled once something changed, and not while saving. */
    val canSave: Boolean get() = changed && !saving
}

/** A snackbar on Settings › Family. */
sealed interface FamilySettingsNotice {
    /** "Family settings saved." */
    data object Saved : FamilySettingsNotice

    /** "Only an admin can change the family settings." */
    data object Forbidden : FamilySettingsNotice

    /** "The server refused these values. Check them and try again." */
    data object Invalid : FamilySettingsNotice

    /** The server refused otherwise, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : FamilySettingsNotice
}
