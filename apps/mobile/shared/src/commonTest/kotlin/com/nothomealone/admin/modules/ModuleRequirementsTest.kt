package com.nothomealone.admin.modules

import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.data.ModuleSwitch
import kotlin.test.Test
import kotlin.test.assertEquals

class ModuleRequirementsTest {
    private fun module(
        key: String,
        on: Boolean = true,
        requires: List<String> = emptyList(),
    ) = ModuleSwitch(key, on, requires, ModulePermission.Edit)

    @Test
    fun aModuleNeedsOnlyTheRequiredModulesThatAreOff() {
        val tasks = module("tasks", on = false)
        val calendar = module("calendar")
        val rewards = module("rewards", on = false, requires = listOf("tasks", "calendar"))
        assertEquals(listOf(tasks), requiredOff(rewards, listOf(calendar, tasks, rewards)))
        assertEquals(emptyList(), requiredOff(calendar, listOf(calendar, tasks, rewards)))
    }

    @Test
    fun switchingOffAModuleTakesThoseNeedingItInTurnInTheModulesOrder() {
        val streaks = module("streaks", requires = listOf("rewards"))
        val tasks = module("tasks")
        val rewards = module("rewards", requires = listOf("tasks"))
        val notes = module("notes")
        assertEquals(listOf(streaks, rewards), goingOffWith("tasks", listOf(streaks, tasks, rewards, notes)))
    }

    @Test
    fun aModuleAlreadyOffDoesNotGoOffAgain() {
        val tasks = module("tasks")
        val rewards = module("rewards", on = false, requires = listOf("tasks"))
        assertEquals(emptyList(), goingOffWith("tasks", listOf(tasks, rewards)))
    }

    @Test
    fun nothingNeedingAModuleGoesOffWithItAlone() {
        assertEquals(emptyList(), goingOffWith("notes", listOf(module("notes"), module("chat"))))
    }
}
