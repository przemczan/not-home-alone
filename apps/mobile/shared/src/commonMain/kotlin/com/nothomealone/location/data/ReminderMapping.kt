package com.nothomealone.location.data

import com.nothomealone.api.models.AddLocationReminder201Response
import com.nothomealone.api.models.AddLocationReminderRequest
import com.nothomealone.api.models.AddLocationReminderRequestLink
import com.nothomealone.api.models.ChangeLocationReminder200Response
import com.nothomealone.api.models.ChangeLocationReminderRequest
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLink
import com.nothomealone.api.models.ListLocationReminders200Response
import com.nothomealone.api.models.ListLocationReminders200ResponseOwnLocation
import com.nothomealone.api.models.ListLocationReminders200ResponseRemindersInner
import com.nothomealone.api.models.ListLocationReminders200ResponseRemindersInnerNotWorking
import com.nothomealone.api.models.ListLocationReminders200ResponseRemindersInnerPlace
import com.nothomealone.api.models.ListLocationReminders200ResponseRemindersInnerPlaceOneOf
import com.nothomealone.api.models.ListLocationReminders200ResponseRemindersInnerPlaceOneOf1
import com.nothomealone.api.models.SetOwnLocationForReminders200Response
import com.nothomealone.links.toApiStoredLink
import com.nothomealone.links.toResolvedLink
import kotlin.time.Instant

internal fun ListLocationReminders200Response.toReminderList(): ReminderList =
    ReminderList(
        reminders = reminders.map { it.toReminder() },
        ownLocation = OwnLocationForReminders(ownLocation.on, ownLocation.blockedBy?.let { ownLocationBlockOf(it.value) }),
    )

internal fun SetOwnLocationForReminders200Response.toOwnLocation(): OwnLocationForReminders =
    OwnLocationForReminders(on, blockedBy?.let { ownLocationBlockOf(it.value) })

// The generator names each route's reminder a type of its own.
internal fun ListLocationReminders200ResponseRemindersInner.toReminder(): Reminder =
    reminderOf(id, text, memberId, `when`.value, place, repeat.value, link, group.value, setAt, lastCameAt, notWorking)

internal fun AddLocationReminder201Response.toReminder(): Reminder =
    reminderOf(id, text, memberId, `when`.value, place, repeat.value, link, group.value, setAt, lastCameAt, notWorking)

internal fun ChangeLocationReminder200Response.toReminder(): Reminder =
    reminderOf(id, text, memberId, `when`.value, place, repeat.value, link, group.value, setAt, lastCameAt, notWorking)

@Suppress("LongParameterList")
private fun reminderOf(
    id: String,
    text: String,
    memberId: String,
    moment: String,
    place: ListLocationReminders200ResponseRemindersInnerPlace,
    repeat: String,
    link: ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLink?,
    group: String,
    setAt: Instant,
    lastCameAt: Instant?,
    notWorking: ListLocationReminders200ResponseRemindersInnerNotWorking?,
): Reminder =
    Reminder(
        id = id,
        text = text,
        memberId = memberId,
        moment = ReminderMoment.entries.first { it.wireValue == moment },
        place = place.toReminderPlace(),
        repeat = ReminderRepeat.entries.first { it.wireValue == repeat },
        link = link?.toResolvedLink(),
        group = ReminderGroup.entries.first { it.wireValue == group },
        setAt = setAt,
        lastCameAt = lastCameAt,
        notWorking =
            notWorking?.let { why ->
                ReminderNotWorking(ReminderProblem.entries.first { it.code == why.reason.value }, why.pausedUntil)
            },
    )

private fun ListLocationReminders200ResponseRemindersInnerPlace.toReminderPlace(): ReminderPlace =
    when (val place = actualInstance) {
        is ListLocationReminders200ResponseRemindersInnerPlaceOneOf -> ReminderPlace.Saved(place.placeId)
        is ListLocationReminders200ResponseRemindersInnerPlaceOneOf1 -> ReminderPlace.AnyOfKind(placeIconOf(place.icon.value))
        else -> error("A reminder's place of an unknown kind")
    }

private fun ReminderPlace.toApiPlace(): ListLocationReminders200ResponseRemindersInnerPlace =
    ListLocationReminders200ResponseRemindersInnerPlace(
        when (this) {
            is ReminderPlace.Saved -> {
                ListLocationReminders200ResponseRemindersInnerPlaceOneOf(
                    ListLocationReminders200ResponseRemindersInnerPlaceOneOf.Kind.place,
                    placeId,
                )
            }

            is ReminderPlace.AnyOfKind -> {
                ListLocationReminders200ResponseRemindersInnerPlaceOneOf1(
                    ListLocationReminders200ResponseRemindersInnerPlaceOneOf1.Kind.any,
                    ListLocationReminders200ResponseRemindersInnerPlaceOneOf1.Icon.entries.first {
                        it.value == icon.wireValue
                    },
                )
            }
        },
    )

internal fun ReminderDraft.toRequest(): AddLocationReminderRequest =
    AddLocationReminderRequest(
        text = text,
        memberId = memberId,
        `when` = AddLocationReminderRequest.`When`.entries.first { it.value == moment.wireValue },
        place = place.toApiPlace(),
        repeat = AddLocationReminderRequest.Repeat.entries.first { it.value == repeat.wireValue },
        link = link?.let { AddLocationReminderRequestLink(it.module, it.itemId) },
    )

/** A removed link is null here as much as one left as it is: [changeReminderBody] tells them apart. */
internal fun ReminderChanges.toRequest(): ChangeLocationReminderRequest =
    ChangeLocationReminderRequest(
        text = text,
        memberId = memberId,
        `when` = moment?.let { moment -> ChangeLocationReminderRequest.`When`.entries.first { it.value == moment.wireValue } },
        place = place?.toApiPlace(),
        repeat = repeat?.let { repeat -> ChangeLocationReminderRequest.Repeat.entries.first { it.value == repeat.wireValue } },
        link = link?.value?.toApiStoredLink(),
    )

private fun ownLocationBlockOf(wireValue: String): OwnLocationBlock = OwnLocationBlock.entries.first { it.wireValue == wireValue }

private val ReminderMoment.wireValue: String
    get() =
        when (this) {
            ReminderMoment.Arrive -> "arrive"
            ReminderMoment.Leave -> "leave"
        }

private val ReminderRepeat.wireValue: String
    get() =
        when (this) {
            ReminderRepeat.Once -> "once"
            ReminderRepeat.EveryTime -> "every-time"
        }

private val ReminderGroup.wireValue: String
    get() =
        when (this) {
            ReminderGroup.NotWorking -> "not-working"
            ReminderGroup.Set -> "set"
            ReminderGroup.Came -> "came"
        }

private val OwnLocationBlock.wireValue: String
    get() =
        when (this) {
            OwnLocationBlock.ViewOnly -> "view-only"
            OwnLocationBlock.ChildWithoutControl -> "child-without-control"
            OwnLocationBlock.SharedDevice -> "shared-device"
        }
