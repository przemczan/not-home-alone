package com.nothomealone.location.data

import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.api.models.ListLocationReminders200Response
import com.nothomealone.data.api.FieldChange
import com.nothomealone.links.ResolvedLink
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

class ReminderMappingTest {
    @Test
    fun readsAReminderWithItsPlaceLinkAndReason() {
        val answer =
            """
            {"reminders":[{"id":"r1","text":"Buy batteries","memberId":"m1","when":"arrive",
            "place":{"kind":"any","icon":"shopping"},"repeat":"every-time",
            "link":{"state":"not-available","module":"tasks"},"group":"not-working","setAt":"2026-12-27T10:00:00Z",
            "lastCameAt":null,"notWorking":{"reason":"own-location-not-used"}}],
            "ownLocation":{"on":false,"blockedBy":"shared-device"}}
            """.trimIndent()

        val list = ApiClient.JSON_DEFAULT.decodeFromString(ListLocationReminders200Response.serializer(), answer).toReminderList()

        assertEquals(
            ReminderList(
                listOf(
                    Reminder(
                        id = "r1",
                        text = "Buy batteries",
                        memberId = "m1",
                        moment = ReminderMoment.Arrive,
                        place = ReminderPlace.AnyOfKind(PlaceIcon.Shopping),
                        repeat = ReminderRepeat.EveryTime,
                        link = ResolvedLink.NotAvailable("tasks"),
                        group = ReminderGroup.NotWorking,
                        setAt = Instant.parse("2026-12-27T10:00:00Z"),
                        lastCameAt = null,
                        notWorking = ReminderNotWorking(ReminderProblem.OwnLocationNotUsed, pausedUntil = null),
                    ),
                ),
                OwnLocationForReminders(on = false, blockedBy = OwnLocationBlock.SharedDevice),
            ),
            list,
        )
    }

    @Test
    fun aChangeSendsOnlyWhatChangedAndARemovedLinkAsNull() {
        assertEquals(
            """{"place":{"kind":"place","placeId":"p1"}}""",
            changeReminderBody(ReminderChanges(place = ReminderPlace.Saved("p1"))).toString(),
        )
        assertEquals("""{"link":null}""", changeReminderBody(ReminderChanges(link = FieldChange(null))).toString())
    }
}
