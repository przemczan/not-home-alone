package com.nothomealone.notes.ui

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.mapNotNull
import kotlin.time.Duration.Companion.seconds
import kotlin.time.TimeMark
import kotlin.time.TimeSource

/**
 * A notice about something done on a screen that closed with it, such as a note deleted while open: the screen it goes
 * back to shows it. One nobody shows within [SHOWN_WITHIN], as when the member went back to another module, is dropped.
 */
class CarriedNotices(
    private val timeSource: TimeSource = TimeSource.Monotonic,
) {
    private class Carried(
        val notice: NotesNotice,
        val since: TimeMark,
    )

    private val waiting = MutableStateFlow<Carried?>(null)

    fun carry(notice: NotesNotice) {
        waiting.value = Carried(notice, timeSource.markNow())
    }

    /** The notices this screen shows, those it [accepts], each to one screen only. */
    fun taken(accepts: (NotesNotice) -> Boolean): Flow<NotesNotice> =
        waiting.mapNotNull { carried ->
            carried
                ?.takeIf { accepts(it.notice) && waiting.compareAndSet(it, null) }
                ?.takeIf { it.since.elapsedNow() < SHOWN_WITHIN }
                ?.notice
        }

    private companion object {
        val SHOWN_WITHIN = 5.seconds
    }
}
