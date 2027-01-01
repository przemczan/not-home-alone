package com.nothomealone.applock

/**
 * The system's prompt for whatever unlocks the phone: a fingerprint, a face or its screen lock
 * (docs/mobile-app/decisions/0043). [AppLock] decides when to use it.
 */
interface UnlockPrompt {
    /** Whether this app has a prompt at all; false, the app lock isn't offered. */
    val isSupported: Boolean get() = true

    /** Whether the phone has a screen lock now, without which nothing can unlock the app. */
    fun hasScreenLock(): Boolean

    /** Opens the phone's settings, to set a screen lock; null where no app may, as on an iPhone. */
    val openScreenLockSettings: (() -> Unit)? get() = null

    /** Whether the title it asks under to open the app may name the app, which Apple asks to leave out. */
    val mayNameApp: Boolean get() = true

    /** Asks under [title], and returns once the member unlocked, closed it or failed. */
    suspend fun ask(title: String): UnlockResult

    /** No prompt, as on the desktop JVM the tests run on. */
    object Unavailable : UnlockPrompt {
        override val isSupported: Boolean = false

        override fun hasScreenLock(): Boolean = false

        override suspend fun ask(title: String): UnlockResult = UnlockResult.NoScreenLock
    }
}

/** What the [UnlockPrompt] answered. */
enum class UnlockResult {
    Unlocked,

    /** The member closed the prompt, or the system did as the app left the screen. */
    Cancelled,

    /** Too many wrong tries, or the phone couldn't ask. */
    Failed,

    /** The phone has no screen lock to unlock with. */
    NoScreenLock,
}
