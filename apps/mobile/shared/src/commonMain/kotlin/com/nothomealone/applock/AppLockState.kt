package com.nothomealone.applock

/** The app lock on this phone, as [AppLock] keeps it. */
data class AppLockState(
    /** When it locks again; null while the app lock is off. */
    val lockAgain: LockAgain? = null,
    val phase: AppLockPhase = AppLockPhase.Reading,
    /** Whether the prompt is still to open by itself, once for each time the app comes to the front locked. */
    val promptDue: Boolean = false,
    /** Whether the last try to unlock failed, which a cancel isn't. */
    val lastTryFailed: Boolean = false,
    /** Whether the phone had a screen lock when last looked. */
    val hasScreenLock: Boolean = true,
    /** Whether the member uses the app now, and not the recent apps or anything else of the system over it. */
    val inUse: Boolean = true,
) {
    val isOn: Boolean get() = lockAgain != null

    /** Whether the screens must not be seen or used. */
    val covers: Boolean get() = phase != AppLockPhase.Open || (isOn && !inUse)
}

enum class AppLockPhase {
    /** The setting isn't read yet, so it may be on. */
    Reading,
    Open,

    /** Off the screen and not locked: covered as it leaves, so nothing shows for a moment before the lock on its return. */
    Away,
    Locked,
}
