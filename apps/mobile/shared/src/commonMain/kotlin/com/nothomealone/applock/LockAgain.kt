package com.nothomealone.applock

import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes

/** When the app lock asks again: once the app was away for [after] or longer (docs/mobile-app/decisions/0043). */
enum class LockAgain(
    val after: Duration,
) {
    AtOnce(Duration.ZERO),
    AfterOneMinute(1.minutes),
    AfterFiveMinutes(5.minutes),
    AfterFifteenMinutes(15.minutes),
    ;

    companion object {
        val Default = AfterOneMinute

        /** The time kept under [name]; one this version doesn't know still locks, after the default time. */
        fun ofKept(name: String?): LockAgain? = name?.let { kept -> entries.firstOrNull { it.name == kept } ?: Default }
    }
}
