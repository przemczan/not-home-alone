package com.nothomealone.platform

import com.nothomealone.language.SystemAppLocales
import kotlinx.coroutines.flow.MutableStateFlow

/** The desktop JVM's connection, for the tests: online until a test says otherwise. */
class JvmNetworkMonitor : NetworkMonitor {
    override val network = MutableStateFlow<String?>("jvm")
}

/** The desktop JVM's app, for the tests: in the foreground until a test says otherwise. */
class JvmAppForeground : AppForeground {
    override val inForeground = MutableStateFlow(true)
}

/** The desktop JVM's per-app language, for the tests: kept in memory, as on Android 13 and later. */
class JvmSystemAppLocales : SystemAppLocales {
    var current: String? = null

    override val supported = true

    override fun language() = current

    override fun setLanguage(language: String?) {
        current = language
    }
}
