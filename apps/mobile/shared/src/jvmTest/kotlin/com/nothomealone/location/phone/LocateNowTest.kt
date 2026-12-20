package com.nothomealone.location.phone

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.time.Clock

class LocateNowTest {
    /** The service as Android would answer: running or not, and what a start for "locate now" comes to. */
    private class FakeService(
        running: Boolean = false,
        var answer: ServiceStart = ServiceStart.Started,
    ) : LocationServiceControl {
        override val running = MutableStateFlow(running)
        val calls = mutableListOf<String>()

        override fun start() {
            calls += "start"
        }

        override fun startToLocate(): ServiceStart {
            calls += "startToLocate"
            return answer
        }

        override fun stop() {
            calls += "stop"
        }
    }

    private class Rig(
        val service: FakeService = FakeService(),
        backgroundGranted: Boolean = true,
    ) {
        val journal = RecordingJournal()
        val liveRequests = LiveRequests(FixedClock)
        val locate =
            LocateNow(
                liveRequests = liveRequests,
                service = service,
                background = { backgroundGranted },
                journal = journal,
                clock = FixedClock,
                channelTexts = { "Locate now" to "When someone in the family asks where you are." },
            )

        val steps get() = journal.of<JournalEvent.Locate>().map { it.step }
    }

    private object FixedClock : Clock {
        override fun now() = START
    }

    @Test
    fun aRunningServiceGoesLive() {
        val rig = Rig(FakeService(running = true))

        rig.locate.onPush("priority=unknown")

        assertEquals(listOf("push received (priority=unknown)", "service running, live mode"), rig.steps)
        assertEquals(START, rig.liveRequests.askedAt.value)
        assertEquals(emptyList(), rig.service.calls)
    }

    @Test
    fun withBackgroundLocationThePushStartsTheServiceToLocate() {
        val rig = Rig()

        rig.locate.onPush("priority=unknown")

        assertEquals(listOf("startToLocate"), rig.service.calls)
        assertEquals(listOf("push received (priority=unknown)", "service started from the push"), rig.steps)
        // Asked before the start, so the run goes live as it begins.
        assertNotNull(rig.liveRequests.askedAt.value)
    }

    @Test
    fun aStartAndroidRefusesWaitsForATap() {
        val rig = Rig(FakeService(answer = ServiceStart.Refused("ForegroundServiceStartNotAllowedException: in the background")))

        rig.locate.onPush("priority=unknown")

        assertEquals(
            "start refused (ForegroundServiceStartNotAllowedException: in the background), waiting for a tap",
            rig.steps.last(),
        )
    }

    @Test
    fun withoutBackgroundLocationNothingStartsUntilATap() {
        val rig = Rig(backgroundGranted = false)

        rig.locate.onPush("priority=unknown")

        assertEquals(emptyList(), rig.service.calls)
        assertEquals("no background permission, waiting for a tap", rig.steps.last())
    }

    @Test
    fun theTapStartsTheServiceToLocateFromTheForeground() {
        val rig = Rig(backgroundGranted = false)
        rig.locate.onPush("priority=unknown")

        rig.locate.onTap()

        assertEquals(listOf("startToLocate"), rig.service.calls)
        assertEquals(listOf("notification tapped", "started from the tap"), rig.steps.takeLast(2))
    }

    @Test
    fun aTapWhileTheServiceRunsOnlyKeepsItLive() {
        val rig = Rig(FakeService(answer = ServiceStart.AlreadyRunning))

        rig.locate.onTap()

        assertEquals("service running, live mode", rig.steps.last())
    }

    @Test
    fun itsPushesShowInAChannelOfTheirOwn() =
        runTest {
            val channel = Rig().locate.channel()

            assertEquals("location.locate", channel.id)
            assertEquals("Locate now", channel.name)
        }
}
