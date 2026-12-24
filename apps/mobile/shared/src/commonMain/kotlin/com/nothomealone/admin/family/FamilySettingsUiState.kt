package com.nothomealone.admin.family

import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.data.cache.LoadState

/** The family's name and time zone, and every module in the server's order. */
data class Family(
    val settings: FamilySettings,
    val modules: List<ModuleSwitch>,
)

/** A module's switch being saved: the module of [key], going [on] or off. */
data class PendingSwitch(
    val key: String,
    val on: Boolean,
)

/** The question before [module] goes off with those that need it, [withIt]. */
data class SwitchingOff(
    val module: ModuleSwitch,
    val withIt: List<ModuleSwitch>,
)

data class FamilySettingsUiState(
    val family: LoadState<Family> = LoadState.Loading,
    /** The name or the time zone is being saved. */
    val saving: Boolean = false,
    val pending: PendingSwitch? = null,
    val confirmingOff: SwitchingOff? = null,
    val offline: Boolean = false,
) {
    val loaded: Family? get() = (family as? LoadState.Content)?.data

    /** Whether [module]'s switch shows on: where it goes while it is saved, else as the server has it. */
    fun shownOn(module: ModuleSwitch): Boolean = if (pending?.key == module.key) pending.on else module.on
}

/** A snackbar on Family. */
sealed interface FamilyNotice {
    data object NameSaved : FamilyNotice

    data object TimeZoneSaved : FamilyNotice

    /** The modules to switch on first, by their keys. */
    data class RequiresOff(
        val moduleKeys: List<String>,
    ) : FamilyNotice

    /** The viewer is no longer an admin. */
    data object SettingsForbidden : FamilyNotice

    data object ModulesForbidden : FamilyNotice

    /** The server took neither the name nor the time zone. */
    data object Invalid : FamilyNotice

    /** The server refused otherwise, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : FamilyNotice
}
