package com.nothomealone.admin.modules

import com.nothomealone.admin.data.ModuleSwitch

/*
 * The web's rules of which modules need which (apps/web/src/surfaces/settings/module-requirements.ts, modules
 * 0016), so Settings › Modules says what a switch needs and what goes off with it before the server answers.
 */

/** The modules [module] requires that are off, which keep its switch from going on: "Needs {{modules}}". */
fun requiredOff(
    module: ModuleSwitch,
    modules: List<ModuleSwitch>,
): List<ModuleSwitch> = modules.filter { other -> !other.on && other.key in module.requires }

/**
 * The modules on that go off with the module of [key] switched off: those requiring it, and those requiring
 * them in turn, in the modules' own order.
 */
fun goingOffWith(
    key: String,
    modules: List<ModuleSwitch>,
): List<ModuleSwitch> {
    val off = mutableSetOf(key)
    var grew = true
    while (grew) {
        grew = false
        for (module in modules) {
            if (module.on && module.key !in off && module.requires.any { it in off }) {
                off += module.key
                grew = true
            }
        }
    }
    return modules.filter { it.key != key && it.key in off }
}
