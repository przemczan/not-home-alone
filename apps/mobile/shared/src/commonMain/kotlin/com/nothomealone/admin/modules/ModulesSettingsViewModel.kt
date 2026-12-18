package com.nothomealone.admin.modules

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.data.AdminRefusal
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.data.toAdminRefusal
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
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
 * Settings › Modules (designs 14.8 and 14.14): a switch per module, in the server's order, each saved at once
 * after a recent sign-in (13.6). A module whose required modules are off can't go on: tapping it says which to
 * switch on first ([requiredOff]). Switching off a module others need asks first, naming every one going off
 * with it ([goingOffWith]). While one switch is saving, it shows where it goes and the others wait.
 */
class ModulesSettingsViewModel(
    private val repository: AdminRepository,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<ModulesNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ModulesNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<ModulesSettingsUiState> =
        combine(repository.modules, local) { modules, local ->
            ModulesSettingsUiState(modules = modules, pending = local.pending, confirmingOff = local.confirmingOff)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ModulesSettingsUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshModules()

    /** A switch flipped to [on]. */
    fun onSwitch(
        module: ModuleSwitch,
        on: Boolean,
    ) {
        val state = uiState.value
        if (state.pending != null || module.on == on) return
        val modules = (state.modules as? LoadState.Content)?.data ?: return
        if (on) {
            val needed = requiredOff(module, modules)
            if (needed.isNotEmpty()) {
                noticeChannel.trySend(ModulesNotice.RequiresOff(needed.map { it.key }))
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

    /** "Switch off" on 14.14: the module and those needing it go off at once. */
    fun onSwitchOffConfirmed() {
        val switchingOff = local.value.confirmingOff ?: return
        local.update { it.copy(confirmingOff = null) }
        switch(switchingOff.module.key, on = false)
    }

    /** Cancel, Back or a tap outside 14.14: every switch stays as it was. */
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
                // Done, the modules load again; Cancelled or HandedOff, the switch goes back as it was.
                repository.switchModule(key, on)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val notice =
                    when (val refusal = (exception as? ApiProblemException)?.toAdminRefusal()) {
                        is AdminRefusal.ModuleRequiresModule -> ModulesNotice.RequiresOff(refusal.moduleKeys)
                        AdminRefusal.Forbidden -> ModulesNotice.Forbidden
                        else -> ModulesNotice.Failed(exception)
                    }
                noticeChannel.send(notice)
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
    val pending: PendingSwitch? = null,
    val confirmingOff: SwitchingOff? = null,
)

/** A switch saving: the module of [key], going [on] or off. */
data class PendingSwitch(
    val key: String,
    val on: Boolean,
)

/** 14.14: [module] about to go off, and [withIt], those on that need it. */
data class SwitchingOff(
    val module: ModuleSwitch,
    val withIt: List<ModuleSwitch>,
)

data class ModulesSettingsUiState(
    val modules: LoadState<List<ModuleSwitch>> = LoadState.Loading,
    val pending: PendingSwitch? = null,
    /** "Switch off {{module}}?" is asked. */
    val confirmingOff: SwitchingOff? = null,
) {
    /** Whether [module]'s switch shows on: where it goes while saving, else as the server has it. */
    fun shownOn(module: ModuleSwitch): Boolean = if (pending?.key == module.key) pending.on else module.on
}

/** A snackbar on Settings › Modules. */
sealed interface ModulesNotice {
    /** "Switch on {{modules}} first.", by the modules' keys. */
    data class RequiresOff(
        val moduleKeys: List<String>,
    ) : ModulesNotice

    /** "Only an admin can switch modules on or off." */
    data object Forbidden : ModulesNotice

    /** The server refused otherwise, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : ModulesNotice
}
