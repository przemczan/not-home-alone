package com.nothomealone.platform

import com.nothomealone.language.SystemAppLocales
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

// Stand-ins until "Sign-in, secure storage and live updates on iOS" (docs/mobile-app/decisions/0033).

/** Keeps secrets in memory, so the member signs in again each time the app starts. */
internal class InMemorySecureStore : SecureStore {
    private val secrets = MutableStateFlow(emptyMap<String, String>())

    override suspend fun get(name: String): String? = secrets.value[name]

    override suspend fun put(
        name: String,
        value: String,
    ) = secrets.update { it + (name to value) }

    override suspend fun remove(name: String) = secrets.update { it - name }
}

/** Always online. */
internal object AlwaysOnline : NetworkMonitor {
    override val network = MutableStateFlow<String?>("ios")
}

/** Always in the foreground: iOS suspends the app soon after it leaves it. */
internal object AlwaysInForeground : AppForeground {
    override val inForeground = MutableStateFlow(true)
}

/** iOS's own per-app language isn't read or set yet: the app keeps the choice alone. */
internal object NoSystemAppLocales : SystemAppLocales {
    override val supported = false

    override fun language(): String? = null

    override fun setLanguage(language: String?) = Unit
}
