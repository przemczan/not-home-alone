package com.nothomealone.location.phone

import com.nothomealone.api.models.GetLocationSharing200ResponseTemporarySharesInner
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_notification_connections
import com.nothomealone.resources.location_phone_notification_integrations
import com.nothomealone.resources.location_phone_notification_own_reminders
import com.nothomealone.resources.location_phone_notification_own_reminders_and_connections
import com.nothomealone.resources.location_phone_notification_own_reminders_and_integrations
import com.nothomealone.resources.location_phone_notification_people_and_integrations
import com.nothomealone.resources.location_phone_notification_people_and_own_reminders
import com.nothomealone.resources.location_phone_notification_people_own_reminders_and_integrations
import com.nothomealone.resources.location_phone_notification_text
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.hours
import kotlin.time.Instant

class SharingStatusTest {
    private fun member(
        id: String,
        name: String,
        role: MemberRole,
        state: MemberState = MemberState.Active,
    ) = Member(id = id, displayName = name, colour = "teal", avatarUrl = null, state = state, role = role)

    private val family =
        listOf(
            member("m1", "Anna", MemberRole.Parent),
            member("m2", "Tomek", MemberRole.Parent),
            member("m3", "Ewa", MemberRole.Parent),
            member("m4", "Ola", MemberRole.Child),
            member("m5", "Jan", MemberRole.Child),
            member("m6", "Piotr", MemberRole.Parent, MemberState.Removed),
        )
    private val ola = signedInAs(MemberRole.Child, id = "m4").member
    private val anna = signedInAs(MemberRole.Parent, id = "m1").member

    @Test
    fun aChildWithoutControlSharesWithEveryActiveParentAndTheChildrenChosen() {
        val status = ownSharingStatus(ola, sharingJson(shareWith = listOf("m5"), stopped = true), family, START)

        assertEquals(OwnSharing.On, status.sharing)
        assertTrue(status.childWithoutControl)
        assertEquals(listOf("Anna", "Tomek", "Ewa", "Jan"), status.viewers.map { it.displayName })
    }

    @Test
    fun aChildWithControlSharesLikeAParent() {
        val status = ownSharingStatus(ola, sharingJson(decidesOwnLocation = true), family, START)

        assertEquals(OwnSharing.Off, status.sharing)
        assertFalse(status.childWithoutControl)
    }

    @Test
    fun anyoneElseSharesWithWhomTheyChoseUnlessStoppedOrPaused() {
        val chosen = sharingJson(shareWith = listOf("m2"))
        assertEquals(listOf("Tomek"), ownSharingStatus(anna, chosen, family, START).viewers.map { it.displayName })
        assertEquals(OwnSharing.On, ownSharingStatus(anna, chosen, family, START).sharing)

        assertEquals(OwnSharing.Off, ownSharingStatus(anna, sharingJson(shareWith = listOf("m2"), stopped = true), family, START).sharing)
        val paused = sharingJson(shareWith = listOf("m2"), pausedUntil = START + 1.hours)
        assertEquals(OwnSharing.Paused, ownSharingStatus(anna, paused, family, START).sharing)
        assertEquals(emptyList(), ownSharingStatus(anna, paused, family, START).viewers)
        assertEquals(START + 1.hours, ownSharingStatus(anna, paused, family, START).pausedUntil)
        // A pause that passed is no pause.
        assertEquals(OwnSharing.On, ownSharingStatus(anna, paused, family, START + 2.hours).sharing)
        assertEquals(null, ownSharingStatus(anna, paused, family, START + 2.hours).pausedUntil)
        // Nobody chosen, or only a removed member, is off.
        assertEquals(OwnSharing.Off, ownSharingStatus(anna, sharingJson(shareWith = listOf("m6")), family, START).sharing)
    }

    @Test
    fun anActiveTemporaryShareAddsItsMembers() {
        fun share(until: Instant?) =
            GetLocationSharing200ResponseTemporarySharesInner(id = "s1", memberIds = listOf("m5"), from = START - 1.hours, until = until)

        val active = sharingJson(temporaryShares = listOf(share(until = null)))
        assertEquals(listOf("Jan"), ownSharingStatus(anna, active, family, START).viewers.map { it.displayName })

        val ended = sharingJson(temporaryShares = listOf(share(until = START)))
        assertEquals(OwnSharing.Off, ownSharingStatus(anna, ended, family, START).sharing)
    }

    @Test
    fun loadsTheSharingAndTheMembers() =
        runTest {
            val api = FakeLocationPhoneApi()
            api.sharing = sharingJson(noticeShown = true)
            val members =
                object : MembersRepository {
                    override val members = flowOf(LoadState.Loading, LoadState.Content(family, START))
                }
            val status = SharingStatus(api, members, MutableStateFlow(signedInAs(MemberRole.Child, id = "m4")), virtualClock())

            val loaded = status.load()

            assertEquals(OwnSharing.On, loaded.sharing)
            assertTrue(loaded.noticeShown)
            status.markNoticeShown()
            assertEquals(1, api.noticesShown)
        }

    @Test
    fun joinsNamesTheLanguagesWay() {
        val and = { rest: String, last: String -> "$rest and $last" }

        assertEquals("", joinNames(emptyList(), and))
        assertEquals("Anna", joinNames(listOf("Anna"), and))
        assertEquals("Anna and Tomek", joinNames(listOf("Anna", "Tomek"), and))
        assertEquals("Anna, Tomek and Ewa", joinNames(listOf("Anna", "Tomek", "Ewa"), and))
    }

    @Test
    fun theNotificationSaysEachMixOfUses() {
        val reminders = setOf(PrivatePurpose.OwnReminders)
        val connections = setOf(PrivatePurpose.Connections)
        val both = reminders + connections

        assertEquals(Res.string.location_phone_notification_text, sharedUseText(PhoneUse.Sharing()))
        assertEquals(Res.string.location_phone_notification_people_and_own_reminders, sharedUseText(PhoneUse.Sharing(reminders)))
        assertEquals(Res.string.location_phone_notification_people_and_integrations, sharedUseText(PhoneUse.Sharing(connections)))
        assertEquals(Res.string.location_phone_notification_people_own_reminders_and_integrations, sharedUseText(PhoneUse.Sharing(both)))

        fun alone(
            purposes: Set<PrivatePurpose>,
            oneSwitch: Boolean = true,
        ) = privateUseText(PhoneUse.Private(purposes, oneSwitch))
        assertEquals(Res.string.location_phone_notification_own_reminders, alone(reminders))
        assertEquals(Res.string.location_phone_notification_integrations, alone(connections))
        assertEquals(Res.string.location_phone_notification_own_reminders_and_integrations, alone(both))
        // An older server's app says "connections" as before.
        assertEquals(Res.string.location_phone_notification_connections, alone(connections, oneSwitch = false))
        assertEquals(Res.string.location_phone_notification_own_reminders_and_connections, alone(both, oneSwitch = false))
    }
}
