package com.nothomealone.location.phone

import platform.Foundation.NSLog

/** The location service's log on iOS, in the phone's system log. */
internal object NsLogLocationJournal : LocationJournal {
    override fun record(event: JournalEvent) = logLocation(event.logLine())
}

internal fun logLocation(line: String) {
    // The line is the format itself: Kotlin can't pass it as an argument of one.
    NSLog("NHA-Location: $line".replace("%", "%%"))
}
