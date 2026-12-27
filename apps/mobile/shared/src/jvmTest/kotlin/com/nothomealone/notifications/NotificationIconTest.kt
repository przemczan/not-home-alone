package com.nothomealone.notifications

import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bot
import com.nothomealone.resources.ic_cpu
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.ic_webhook
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

/** What stands before a notification: its member, or the icon of what it is about. */
class NotificationIconTest {
    private val anna = Member("m1", "Anna", "teal", avatarUrl = null, state = MemberState.Active)

    private fun notification(
        titleKey: String,
        namespace: String = "notifications",
        params: Map<String, Any> = emptyMap(),
    ) = Notification("n1", namespace, titleKey, null, params, null, Instant.parse("2026-12-22T09:38:00Z"), null)

    private fun givenBy(name: String) = notification("notifications.taskGiven.title", "tasks", mapOf("giverName" to name))

    @Test
    fun whatConnectionsAreAboutHasItsOwnIcon() {
        mapOf(
            "connection-message.title" to Res.drawable.ic_plug,
            "assistant-connected.title" to Res.drawable.ic_bot,
            "ai-provider-needs-admin.title" to Res.drawable.ic_cpu,
            "webhook-switched-off.title" to Res.drawable.ic_webhook,
        ).forEach { (titleKey, icon) -> assertEquals(icon, notificationIcon(notification(titleKey)), titleKey) }
    }

    @Test
    fun aTaskFromAConnectionHasThePlugOnceTheMembersAreKnown() {
        assertEquals(Res.drawable.ic_plug, notificationIcon(givenBy("Home Assistant"), listOf(anna)))
        assertEquals(Res.drawable.ic_square_check, notificationIcon(givenBy("Home Assistant")))
        assertEquals(anna, actorOf(givenBy("Anna"), listOf(anna)))
    }

    @Test
    fun whoIsHomeShowsTheHouseThoughItNamesAMember() {
        val moved = notification("notifications.homeOrAway.title", "location", mapOf("memberName" to "Anna", "placeName" to "Home"))

        assertEquals(null, actorOf(moved, listOf(anna)))
        assertEquals(Res.drawable.ic_house, notificationIcon(moved, listOf(anna)))
    }
}
