package com.nothomealone.admin.family

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.data.AdminRefusal
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.data.toAdminRefusal
import com.nothomealone.admin.modules.goingOffWith
import com.nothomealone.admin.modules.requiredOff
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Family: its name, its time zone and its modules, each saved by itself after a recent sign-in; one the member didn't
 * confirm leaves everything as it was. A module whose required modules are off can't go on ([requiredOff]), and
 * switching off one that others need asks first, as they go off with it ([goingOffWith]).
 */
class FamilySettingsViewModel(
    private val repository: AdminRepository,
    offlineState: OfflineState,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<FamilyNotice>(Channel.BUFFERED)
    private val saves = Mutex()

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<FamilyNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<FamilySettingsUiState> =
        combine(
            repository.familySettings,
            repository.modules,
            local,
            offlineState.offline,
        ) { settings, modules, local, offline ->
            FamilySettingsUiState(
                family = familyOf(settings, modules),
                saving = local.saving,
                pending = local.pending,
                confirmingOff = local.confirmingOff,
                offline = offline != null,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), FamilySettingsUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() =
        coroutineScope {
            launch { repository.refreshFamilySettings() }
            launch { repository.refreshModules() }
            Unit
        }

    /** An empty [name] saves none, and the app says NotHomeAlone. */
    fun onSaveName(name: String) = save(FamilyNotice.NameSaved) { it.copy(name = name.trim().ifEmpty { null }) }

    fun onTimeZoneChosen(timeZone: String) = save(FamilyNotice.TimeZoneSaved) { it.copy(timeZone = timeZone) }

    /**
     * Saves the settings as [change] makes them: the server takes both at once, so the other goes as it is. One made while
     * another saves waits for it, and starts from what that one saved.
     */
    private fun save(
        saved: FamilyNotice,
        change: (FamilySettings) -> FamilySettings,
    ) {
        viewModelScope.launch {
            saves.withLock {
                val settings = (repository.familySettings.first() as? LoadState.Content)?.data ?: return@withLock
                local.update { it.copy(saving = true) }
                try {
                    if (repository.changeFamilySettings(change(settings)) is RecentSignInResult.Done) noticeChannel.send(saved)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (exception: Exception) {
                    noticeChannel.send(
                        when ((exception as? ApiProblemException)?.toAdminRefusal()) {
                            AdminRefusal.Forbidden -> FamilyNotice.SettingsForbidden
                            AdminRefusal.Invalid -> FamilyNotice.Invalid
                            else -> FamilyNotice.Failed(exception)
                        },
                    )
                } finally {
                    local.update { it.copy(saving = false) }
                }
            }
        }
    }

    fun onSwitch(
        module: ModuleSwitch,
        on: Boolean,
    ) {
        val modules = uiState.value.loaded?.modules ?: return
        if (local.value.pending != null || module.on == on) return
        if (on) {
            val needed = requiredOff(module, modules)
            if (needed.isNotEmpty()) {
                noticeChannel.trySend(FamilyNotice.RequiresOff(needed.map { it.key }))
                return
            }
        } else {
            val withIt = goingOffWith(module.key, modules)
            if (withIt.isNotEmpty()) {
                local.update { it.copy(confirmingOff = SwitchingOff(module, withIt)) }
                return
            }
        }
        switch(module.key, on)
    }

    /** The server switches off those that need the module too. */
    fun onSwitchOffConfirmed() {
        val switchingOff = local.value.confirmingOff ?: return
        local.update { it.copy(confirmingOff = null) }
        switch(switchingOff.module.key, on = false)
    }

    fun onSwitchOffDismissed() {
        local.update { it.copy(confirmingOff = null) }
    }

    private fun switch(
        key: String,
        on: Boolean,
    ) {
        if (local.value.pending != null) return
        local.update { it.copy(pending = PendingSwitch(key, on)) }
        viewModelScope.launch {
            try {
                // Done, the modules load again; not confirmed, the switch goes back as it was.
                repository.switchModule(key, on)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(
                    when (val refusal = (exception as? ApiProblemException)?.toAdminRefusal()) {
                        is AdminRefusal.ModuleRequiresModule -> FamilyNotice.RequiresOff(refusal.moduleKeys)
                        AdminRefusal.Forbidden -> FamilyNotice.ModulesForbidden
                        else -> FamilyNotice.Failed(exception)
                    },
                )
            } finally {
                local.update { it.copy(pending = null) }
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

private data class LocalState(
    val saving: Boolean = false,
    val pending: PendingSwitch? = null,
    val confirmingOff: SwitchingOff? = null,
)

/** Both as one, from when the older of them loaded: an error while either is missing, stale once either couldn't refresh. */
private fun familyOf(
    settings: LoadState<FamilySettings>,
    modules: LoadState<List<ModuleSwitch>>,
): LoadState<Family> =
    when {
        settings is LoadState.Error -> {
            settings
        }

        modules is LoadState.Error -> {
            modules
        }

        settings is LoadState.Content && modules is LoadState.Content -> {
            LoadState.Content(
                Family(settings.data, modules.data),
                loadedAt = minOf(settings.loadedAt, modules.loadedAt),
                staleError = settings.staleError ?: modules.staleError,
            )
        }

        else -> {
            LoadState.Loading
        }
    }
