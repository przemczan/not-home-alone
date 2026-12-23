package com.nothomealone.notes.ui

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Duration.Companion.seconds
import kotlin.time.TestTimeSource

@OptIn(ExperimentalCoroutinesApi::class)
class CarriedNoticesTest {
    private val time = TestTimeSource()
    private val carried = CarriedNotices(time)

    @Test
    fun aNoticeWaitsForTheScreenThatAcceptsItAndShowsOnce() =
        runTest(UnconfinedTestDispatcher()) {
            val closing = mutableListOf<NotesNotice>()
            val opening = mutableListOf<NotesNotice>()
            val later = mutableListOf<NotesNotice>()

            backgroundScope.launch { carried.taken { false }.toList(closing) }
            carried.carry(NotesNotice.KeptBoth("n9"))
            backgroundScope.launch { carried.taken { it == NotesNotice.KeptBoth("n9") }.toList(opening) }
            backgroundScope.launch { carried.taken { true }.toList(later) }

            assertEquals(emptyList(), closing)
            assertEquals(listOf<NotesNotice>(NotesNotice.KeptBoth("n9")), opening)
            assertEquals(emptyList(), later)
        }

    @Test
    fun aNoticeNobodyShowedInTimeIsDropped() =
        runTest(UnconfinedTestDispatcher()) {
            val shown = mutableListOf<NotesNotice>()

            carried.carry(NotesNotice.Made)
            time += 6.seconds
            backgroundScope.launch { carried.taken { true }.toList(shown) }

            assertEquals(emptyList(), shown)
        }
}
