package com.nothomealone.location.phone

import com.nothomealone.auth.SessionState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

class SharingResumptionTest {
    /** The app as iOS starts it for a wake-up: the kept session isn't read yet. */
    private class Rig(
        private val kept: SessionState = signedInAs(),
        private val pauseEnd: Instant? = null,
        private val check: SharingCheck = SharingCheck { SharingVerdict.Stop(StopReason.SharingPaused) },
    ) {
        val service = JvmLocationServiceControl()
        private val session = MutableStateFlow<SessionState>(SessionState.Starting)
        var readable = true

        private val resumption =
            SharingResumption(
                session = session,
                restore = {
                    check(readable) { "locked" }
                    session.value = kept
                },
                service = service,
                check = check,
                recheck = SharingRecheck(),
                pauseEnd = { pauseEnd },
                clock =
                    object : Clock {
                        override fun now() = START
                    },
            )

        suspend fun resume() = resumption.resume()
    }

    @Test
    fun sharingGoesOnOnceTheKeptSessionIsRead() =
        runTest {
            val rig = Rig()
            rig.readable = false

            assertFailsWith<IllegalStateException> { rig.resume() }
            assertFalse(rig.service.running.value)
            rig.readable = true

            assertEquals(Resumed.Running, rig.resume())
            assertTrue(rig.service.running.value)
        }

    @Test
    fun aPauseHoldsUntilItsEnd() =
        runTest {
            val paused = Rig(pauseEnd = START + 1.minutes)
            val ended = Rig(pauseEnd = START)

            assertEquals(Resumed.Paused, paused.resume())
            assertFalse(paused.service.running.value)
            assertEquals(Resumed.Running, ended.resume())
            assertTrue(ended.service.running.value)
        }

    @Test
    fun ownRemindersGoOnThroughAPause() =
        runTest {
            val needed =
                Rig(pauseEnd = START + 1.minutes, check = { SharingVerdict.Send(PhoneUse.Private(setOf(PrivatePurpose.OwnReminders))) })
            val offline = Rig(pauseEnd = START + 1.minutes, check = { error("offline") })

            assertEquals(Resumed.Running, needed.resume())
            assertTrue(needed.service.running.value)
            assertEquals(Resumed.Paused, offline.resume())
            assertFalse(offline.service.running.value)
        }

    @Test
    fun nothingStartsWithNobodySignedIn() =
        runTest {
            val rig = Rig(kept = SessionState.NoServer())

            assertEquals(Resumed.SignedOut, rig.resume())
            assertFalse(rig.service.running.value)
        }
}
