package com.nothomealone.location.phone

import com.nothomealone.api.models.GetLocationSharing200Response.Location
import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.notifications.push.PushApi
import com.nothomealone.notifications.push.PushInfo
import com.nothomealone.notifications.push.PushSubscription
import com.nothomealone.platform.JvmAppForeground
import com.nothomealone.platform.JvmNetworkMonitor
import io.ktor.http.Headers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class LocationSharingStarterTest {
    /** The starter on fakes, with the server's own check, for Anna sharing with Tomek, on the test's virtual time. */
    private class Rig(
        scope: TestScope,
    ) {
        val clock = scope.virtualClock()
        val api = FakeLocationPhoneApi().apply { sharing = sharingJson(shareWith = listOf("m2")) }
        val service = JvmLocationServiceControl()
        val foreground = JvmAppForeground()
        val alarm = FakePauseEndAlarm()
        val queue = FakeLocationQueueDao()
        val ownLocationChanged = MutableSharedFlow<Unit>()
        private val session = MutableStateFlow<SessionState>(signedInAs())
        private val pauseEnd = PauseEnd(alarm, clock)
        private val family =
            object : MembersRepository {
                override val members =
                    flowOf(
                        LoadState.Content(
                            listOf(member("m1", "Anna"), member("m2", "Tomek")),
                            START,
                        ),
                    )
            }
        private val push =
            object : PushApi {
                override suspend fun pushInfo() = PushInfo(vapidPublicKey = "key", sharedDevice = false, endpoint = null)

                override suspend fun saveSubscription(subscription: PushSubscription) = Unit

                override suspend fun deleteSubscription() = Unit
            }
        private val modules =
            EnabledModules(QueryCache(), { emptyList() }) {
                listOf(
                    ListModules200ResponseModulesInner(
                        key = ModuleKeys.LOCATION,
                        on = true,
                        requires = emptyList(),
                        permission = ListModules200ResponseModulesInner.Permission.edit,
                    ),
                )
            }
        val starter =
            LocationSharingStarter(
                session = session,
                enabledModules = modules,
                sharingCheck =
                    ServerSharingCheck(
                        push,
                        SharingStatus(api, family, session, clock),
                        pauseEnd,
                        api,
                        SendingWithoutSharing(canSend = true),
                    ),
                phoneLocation = FakePhoneLocationMonitor(),
                phoneState = PhoneStateReporter(api, session, RecordingJournal(), clock),
                service = service,
                networkMonitor = JvmNetworkMonitor(),
                foreground = foreground,
                pauseEnd = pauseEnd,
                queue = queue,
                recheck = SharingRecheck(),
                ownLocationChanged = ownLocationChanged,
                clock = clock,
            )

        val running: Boolean get() = service.running.value

        private fun member(
            id: String,
            name: String,
        ) = Member(id = id, displayName = name, colour = "teal", avatarUrl = null, state = MemberState.Active, role = MemberRole.Parent)
    }

    private fun TestScope.started(rig: Rig) {
        backgroundScope.launch { rig.starter.run() }
        runCurrent()
    }

    private fun TestScope.after(duration: Duration) {
        advanceTimeBy(duration)
        runCurrent()
    }

    private val pauseEnd = START + 1.hours

    @Test
    fun aPauseTheCheckFindsStartsSharingAgainWhenItEnds() =
        runTest {
            val rig = Rig(this)
            rig.api.sharing = sharingJson(shareWith = listOf("m2"), pausedUntil = pauseEnd)
            started(rig)
            assertFalse(rig.running)
            // The alarm wakes the app then, closed too.
            assertEquals(pauseEnd, rig.alarm.setAt)

            after(1.hours - 1.seconds)
            assertFalse(rig.running)
            after(1.seconds)

            assertTrue(rig.running)
            // On again: no pause is left to wake from.
            assertNull(rig.alarm.setAt)
        }

    @Test
    fun aPauseHereStopsTheServiceAtOnceDropsWhatItQueuedAndStartsItAgainWhenItEnds() =
        runTest {
            val rig = Rig(this)
            started(rig)
            assertTrue(rig.running)
            val queued = QueuedPositionEntity("q1", 52.0, 21.0, 10.0, START.toEpochMilliseconds(), LocationMode.Still.wire, false, null)
            rig.queue.add(listOf(queued), LocationTuning.QUEUE_CAP)
            // The server keeps the pause the member saved.
            rig.api.sharing = sharingJson(shareWith = listOf("m2"), pausedUntil = pauseEnd)

            rig.starter.switchedOff(pausedUntil = pauseEnd)

            assertFalse(rig.running)
            assertEquals(0, rig.queue.count())
            assertEquals(pauseEnd, rig.alarm.setAt)
            after(1.hours)
            assertTrue(rig.running)
        }

    @Test
    fun aStopHereForgetsThePause() =
        runTest {
            val rig = Rig(this)
            rig.api.sharing = sharingJson(shareWith = listOf("m2"), pausedUntil = pauseEnd)
            started(rig)
            rig.api.sharing = sharingJson(shareWith = listOf("m2"), stopped = true)

            rig.starter.switchedOff(pausedUntil = null)

            assertNull(rig.alarm.setAt)
            after(2.hours)
            assertFalse(rig.running)
        }

    @Test
    fun aReturnToTheForegroundChecksAgainAsSharingMayHaveGoneOnElsewhere() =
        runTest {
            val rig = Rig(this)
            rig.api.sharing = sharingJson(shareWith = listOf("m2"), stopped = true)
            started(rig)
            assertFalse(rig.running)
            // Switched on on another device, which tells this phone nothing.
            rig.api.sharing = sharingJson(shareWith = listOf("m2"))

            rig.foreground.inForeground.value = false
            runCurrent()
            assertFalse(rig.running)
            rig.foreground.inForeground.value = true
            runCurrent()

            assertTrue(rig.running)
        }

    @Test
    fun aStopHereStartsTheServiceAgainForOwnRemindersWithNothingLeftQueued() =
        runTest {
            val rig = Rig(this)
            rig.api.sendFor = { setOf(PrivatePurpose.OwnReminders) }
            started(rig)
            val queued = QueuedPositionEntity("q1", 52.0, 21.0, 10.0, START.toEpochMilliseconds(), LocationMode.Still.wire, false, null)
            rig.queue.add(listOf(queued), LocationTuning.QUEUE_CAP)
            rig.api.sharing = sharingJson(shareWith = listOf("m2"), stopped = true)

            rig.starter.switchedOff(pausedUntil = null)
            assertFalse(rig.running)
            assertEquals(0, rig.queue.count())
            runCurrent()

            assertTrue(rig.running)
        }

    @Test
    fun aReminderThatNeedsTheLocationStartsTheServiceAndAnOlderServerNeverDoes() =
        runTest {
            val rig = Rig(this)
            rig.api.sharing = sharingJson(stopped = true)
            rig.api.sendFor = {
                throw ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty)
            }
            started(rig)
            assertFalse(rig.running)
            assertEquals(listOf(PrivatePurpose.entries.toSet()), rig.api.sendingPhones)

            rig.api.sendFor = { setOf(PrivatePurpose.OwnReminders) }
            rig.starter.privateUseChanged()
            runCurrent()

            assertTrue(rig.running)
        }

    @Test
    fun aPauseOfTheSwitchHeardOfFromElsewhereIsPlannedForAndOwnRemindersStartAgainAtItsEnd() =
        runTest {
            val rig = Rig(this)
            rig.api.sharing = sharingJson(location = Location.off, stopped = true)
            started(rig)
            rig.api.sharing = sharingJson(location = Location.paused, pausedUntil = pauseEnd)

            rig.ownLocationChanged.emit(Unit)
            runCurrent()
            assertFalse(rig.running)
            assertEquals(pauseEnd, rig.alarm.setAt)

            // On again by itself, with nobody seeing the member.
            rig.api.sharing = sharingJson(location = Location.on, pausedUntil = pauseEnd)
            rig.api.sendFor = { setOf(PrivatePurpose.OwnReminders) }
            after(1.hours)
            assertTrue(rig.running)
            assertNull(rig.alarm.setAt)
        }

    @Test
    fun turnedOnWithNothingToSendForStartsNothing() =
        runTest {
            val rig = Rig(this)
            rig.api.sharing = sharingJson(location = Location.on)
            started(rig)

            rig.starter.turnedOn(phoneSends = false)
            runCurrent()

            assertFalse(rig.running)
        }
}
