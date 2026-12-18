package com.nothomealone.admin

import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.family.FamilySettingsUiState
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.admin.modules.ModulesSettingsUiState
import com.nothomealone.admin.modules.SwitchingOff
import com.nothomealone.data.cache.LoadState

/** The Nowaks' family settings and modules, as designs 14.7, 14.8 and 14.14 show them. */
object SettingsStates {
    val nowaks = FamilySettings(name = "The Nowaks", timeZone = "Europe/Warsaw")

    private fun module(
        key: String,
        on: Boolean = true,
        requires: List<String> = emptyList(),
    ) = ModuleSwitch(key = key, on = on, requires = requires, permission = ModulePermission.Edit)

    val shopping = module("shopping-list")
    val calendar = module("calendar")
    val chat = module("chat")
    val tasks = module("tasks")
    val rewards = module("rewards", requires = listOf("tasks"))
    val notes = module("notes")

    /** 14.14: every module on. */
    val allOn = listOf(shopping, calendar, chat, tasks, rewards, notes)

    /** 14.8: Tasks off, so Rewards needs it. */
    val tasksOff = listOf(shopping, calendar, chat, tasks.copy(on = false), rewards.copy(on = false), notes)

    fun family(settings: LoadState<FamilySettings> = MembersStates.content(nowaks)) =
        FamilySettingsUiState(
            settings = settings,
            name = (settings as? LoadState.Content)?.data?.name.orEmpty(),
            timeZone = (settings as? LoadState.Content)?.data?.timeZone.orEmpty(),
        )

    fun modules(
        modules: LoadState<List<ModuleSwitch>> = MembersStates.content(tasksOff),
        confirmingOff: SwitchingOff? = null,
    ) = ModulesSettingsUiState(modules = modules, confirmingOff = confirmingOff)

    /** 14.14: Anna switching Tasks off, with Rewards going off too. */
    val switchingTasksOff = SwitchingOff(tasks, listOf(rewards))
}
