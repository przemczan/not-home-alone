package com.nothomealone.admin

import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.family.Family
import com.nothomealone.admin.family.FamilySettingsUiState
import com.nothomealone.admin.family.SwitchingOff
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.profile.ProfileClock
import kotlin.time.Instant

/** The Nowaks' name, time zone and modules, as an admin sees them on Family. */
object SettingsStates {
    internal val clock = ProfileClock(now = Instant.parse("2026-12-18T08:41:00Z"), zone = MembersStates.clock.zone)

    val nowaks = FamilySettings(name = "The Nowaks", timeZone = "Europe/Warsaw")

    private fun module(
        key: String,
        on: Boolean = true,
        requires: List<String> = emptyList(),
    ) = ModuleSwitch(key = key, on = on, requires = requires, permission = ModulePermission.Edit)

    private val shopping = module("shopping-list")
    private val calendar = module("calendar")
    private val chat = module("chat")
    val tasks = module("tasks")
    val rewards = module("rewards", requires = listOf("tasks"))
    val notes = module("notes")

    val allOn = listOf(shopping, calendar, chat, tasks, rewards, notes)

    /** Tasks off, so Rewards can't go on. */
    val tasksOff = listOf(shopping, calendar, chat, tasks.copy(on = false), rewards.copy(on = false), notes)

    fun family(
        settings: FamilySettings = nowaks,
        modules: List<ModuleSwitch> = allOn,
    ) = FamilySettingsUiState(family = MembersStates.content(Family(settings, modules)))

    /** Tasks about to go off, and Rewards with it. */
    val switchingTasksOff = family().copy(confirmingOff = SwitchingOff(tasks, listOf(rewards)))
}
