package com.nothomealone.modules

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The keys of the modules with a screen on one of the shell's back stacks, Today's sections included, which the shell keeps up to date
 * and the live-updates socket subscribes for (docs/mobile-app/decisions/0005).
 */
class ModulesOnBackStack {
    private val current = MutableStateFlow<Set<String>>(emptySet())
    val keys: StateFlow<Set<String>> = current.asStateFlow()

    fun update(keys: Set<String>) {
        current.value = keys
    }
}
