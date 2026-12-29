package com.nothomealone.live

import com.nothomealone.justsayit.JustSayItQueries
import com.nothomealone.members.MembersQueries
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleQueries
import com.nothomealone.notifications.NotificationQueries
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LiveProtocolTest {
    private val protocol = LiveProtocol(mapOf(ITEM_TICKED to setOf(LISTS_QUERY)))
    private val events = listOf("module-switched", ITEM_TICKED)

    private fun subscribed(
        streamId: String = STREAM,
        sequence: Long = 10,
        catchUp: CatchUp = CatchUp.None,
    ) = SubscribedMessage(streamId, sequence, events, catchUp)

    private fun event(
        type: String = ITEM_TICKED,
        sequence: Long? = null,
        fields: Map<String, String> = emptyMap(),
    ) = EventMessage(LiveEvent(type, "2026-12-16T08:00:00Z", sequence, JsonObject(fields.mapValues { JsonPrimitive(it.value) })))

    @Test
    fun theFirstSubscribeHasNoResume() {
        assertEquals(SubscribeMessage(events), protocol.subscribe(events))
    }

    @Test
    fun aReconnectResumesFromTheLastSequenceSeen() {
        protocol.subscribe(events)
        protocol.receive(subscribed(sequence = 10))
        protocol.receive(event(sequence = 11))
        protocol.receive(event(sequence = 12))

        assertEquals(Resume(STREAM, 12), protocol.subscribe(events).resume)
    }

    @Test
    fun eventsWithNoSequenceDontMoveTheResumePoint() {
        protocol.subscribe(events)
        protocol.receive(subscribed(sequence = 10))
        protocol.receive(event(type = "chat.typing", sequence = null))

        assertEquals(Resume(STREAM, 10), protocol.subscribe(events).resume)
    }

    @Test
    fun anOlderEventDoesntMoveTheResumePointBack() {
        protocol.subscribe(events)
        protocol.receive(subscribed(sequence = 10))
        protocol.receive(event(sequence = 8))

        assertEquals(Resume(STREAM, 10), protocol.subscribe(events).resume)
    }

    @Test
    fun replayedInvalidatesNothingItselfAndTheReplayedEventsTheirQueries() {
        protocol.subscribe(events)
        protocol.receive(subscribed(sequence = 10))
        protocol.subscribe(events)

        assertEquals(Invalidation.None, protocol.receive(subscribed(sequence = 14, catchUp = CatchUp.Replayed)))
        assertEquals(Invalidation.Keys(setOf(LISTS_QUERY)), protocol.receive(event(sequence = 12)))
        assertEquals(Resume(STREAM, 14), protocol.subscribe(events).resume)
    }

    @Test
    fun refetchAllInvalidatesEverything() {
        protocol.subscribe(events)
        protocol.receive(subscribed())
        protocol.subscribe(events)

        assertEquals(Invalidation.Everything, protocol.receive(subscribed(sequence = 90, catchUp = CatchUp.RefetchAll)))
    }

    @Test
    fun aNewStreamInvalidatesEverythingAndResumesFromIt() {
        protocol.subscribe(events)
        protocol.receive(subscribed(sequence = 40))
        protocol.subscribe(events)

        assertEquals(Invalidation.Everything, protocol.receive(subscribed(streamId = OTHER_STREAM, sequence = 3)))
        assertEquals(Resume(OTHER_STREAM, 3), protocol.subscribe(events).resume)
    }

    @Test
    fun theFirstStreamInvalidatesNothing() {
        protocol.subscribe(events)

        assertEquals(Invalidation.None, protocol.receive(subscribed()))
    }

    @Test
    fun anEventInvalidatesTheQueriesMappedToItsType() {
        assertEquals(Invalidation.Keys(setOf(LISTS_QUERY)), protocol.receive(event()))
        assertEquals(Invalidation.None, protocol.receive(event(type = "calendar.event-changed")))
    }

    @Test
    fun notificationsChangedInvalidatesTheListAndTheUnreadCount() {
        assertEquals(Invalidation.Keys(setOf(NotificationQueries.ROOT)), protocol.receive(event(type = "notifications-changed")))
    }

    @Test
    fun membersChangedInvalidatesTheMemberList() {
        assertEquals(Invalidation.Keys(setOf(MembersQueries.MEMBERS)), protocol.receive(event(type = "members-changed")))
        assertTrue("members-changed" in LiveProtocol.platformEvents)
    }

    @Test
    fun barChangedInvalidatesTheMembersPicks() {
        assertEquals(Invalidation.Keys(setOf(ModuleQueries.BAR)), protocol.receive(event(type = "bar-changed")))
        assertTrue("bar-changed" in LiveProtocol.platformEvents)
    }

    @Test
    fun aModuleSwitchedInvalidatesTheModulesItsDataTheNotificationsAndJustSayIt() {
        val switched = event(type = "module-switched", sequence = 11, fields = mapOf("moduleKey" to ModuleKeys.SHOPPING_LIST))
        val changed = event(type = "permissions-changed", sequence = 12, fields = mapOf("moduleKey" to ModuleKeys.SHOPPING_LIST))
        val expected =
            Invalidation.Keys(
                setOf(ModuleQueries.ENABLED, NotificationQueries.ROOT, JustSayItQueries.OFFER, ModuleKeys.SHOPPING_LIST),
            )

        assertEquals(expected, protocol.receive(switched))
        assertEquals(expected, protocol.receive(changed))
    }

    @Test
    fun refusedChangesNothing() {
        protocol.subscribe(events)
        protocol.receive(subscribed(sequence = 10))

        assertEquals(Invalidation.None, protocol.receive(RefusedMessage("too many event types")))
        assertEquals(Resume(STREAM, 10), protocol.subscribe(events).resume)
    }

    @Test
    fun theSubscriptionIsThePlatformsEventsAndThoseOfTheModulesOnABackStack() {
        val moduleEvents = mapOf(ModuleKeys.SHOPPING_LIST to setOf(ITEM_TICKED), ModuleKeys.CHAT to setOf("chat.message-sent"))

        assertEquals(LiveProtocol.platformEvents, LiveProtocol.eventTypes(moduleEvents, emptySet()))
        assertEquals(
            LiveProtocol.platformEvents + ITEM_TICKED,
            LiveProtocol.eventTypes(moduleEvents, setOf(ModuleKeys.SHOPPING_LIST)),
        )
    }

    @Test
    fun theSubscriptionStopsAtTheLimit() {
        val many = mapOf(ModuleKeys.NOTES to (1..300).map { "notes.event-$it" }.toSet())

        assertEquals(SUBSCRIBE_EVENTS_MAX, LiveProtocol.eventTypes(many, setOf(ModuleKeys.NOTES)).size)
    }

    @Test
    fun theModulesInvalidationsAreJoined() {
        val invalidations = LiveProtocol.invalidations(listOf(ShoppingListEntry, ShoppingListEntry))

        assertEquals(mapOf(ITEM_TICKED to setOf(LISTS_QUERY)), invalidations)
    }

    @Test
    fun messagesReadAndWriteTheWireFormat() {
        assertEquals(
            """{"type":"subscribe","events":["module-switched"],"resume":{"streamId":"$STREAM","sequence":4}}""",
            SubscribeMessage(listOf("module-switched"), Resume(STREAM, 4)).encode(),
        )
        assertEquals("""{"type":"subscribe","events":[]}""", SubscribeMessage(emptyList()).encode())
        assertEquals(
            subscribed(sequence = 3, catchUp = CatchUp.RefetchAll),
            decodeServerMessage(
                """{"type":"subscribed","streamId":"$STREAM","sequence":3,"events":["module-switched","$ITEM_TICKED"],"catchUp":"refetch-all"}""",
            ),
        )
        val event =
            assertIs<EventMessage>(
                decodeServerMessage(
                    """{"type":"event","event":{"type":"$ITEM_TICKED","occurredAt":"2026-12-16T08:00:00Z","sequence":5,"listId":"l1"}}""",
                ),
            ).event
        assertEquals(LiveEvent(ITEM_TICKED, "2026-12-16T08:00:00Z", 5, JsonObject(mapOf("listId" to JsonPrimitive("l1")))), event)
        assertEquals("l1", event.stringField("listId"))
    }

    @Test
    fun anUnknownMessageIsSkipped() {
        assertNull(decodeServerMessage("""{"type":"welcome","motd":"hi"}"""))
        assertNull(decodeServerMessage("not json"))
        assertNull(decodeServerMessage("""{"type":"event","event":{"occurredAt":"2026-12-16T08:00:00Z"}}"""))
    }

    private companion object {
        const val STREAM = "6f1c1d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f"
        const val OTHER_STREAM = "0b7e2f43-9c1d-4a5e-b6f7-8091a2b3c4d5"
    }
}
