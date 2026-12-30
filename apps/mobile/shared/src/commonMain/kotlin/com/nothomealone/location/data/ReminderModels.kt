package com.nothomealone.location.data

import com.nothomealone.data.api.FieldChange
import com.nothomealone.links.ResolvedLink
import com.nothomealone.links.StoredLink
import kotlin.time.Instant

/** One of the caller's own reminders at a place (docs/location/reminders.md), which only they see. */
data class Reminder(
    val id: String,
    val text: String,
    /** Who arrives or leaves: the caller, or someone who shares with them. */
    val memberId: String,
    val moment: ReminderMoment,
    val place: ReminderPlace,
    val repeat: ReminderRepeat,
    /** The linked item as the caller sees it now; null without one. */
    val link: ResolvedLink?,
    val group: ReminderGroup,
    val setAt: Instant,
    /** When it last came; null if it never has. */
    val lastCameAt: Instant?,
    /** Why it can't work now, as the server says; null while it can, and once a one-time reminder came. */
    val notWorking: ReminderNotWorking?,
)

enum class ReminderMoment { Arrive, Leave }

enum class ReminderRepeat { Once, EveryTime }

/** The list's groups, in the order it shows them. */
enum class ReminderGroup { NotWorking, Set, Came }

/** Where a reminder comes. */
sealed interface ReminderPlace {
    /** One saved place, whose id stays after the place is deleted. */
    data class Saved(
        val placeId: String,
    ) : ReminderPlace

    /** Any place with [icon], those added later too; never the plain pin. */
    data class AnyOfKind(
        val icon: PlaceIcon,
    ) : ReminderPlace
}

data class ReminderNotWorking(
    val reason: ReminderProblem,
    /**
     * For [ReminderProblem.PersonPaused]: until when, as the map says. For [ReminderProblem.OwnLocationNotUsed]: until when
     * the member's location is paused; null while it is off.
     */
    val pausedUntil: Instant?,
)

/** The server's codes for why a reminder can't work (docs/location/reminders.md#when-it-cant-work). */
enum class ReminderProblem(
    val code: String,
) {
    PlaceDeleted("place-deleted"),
    NoPlaceOfTheKind("no-place-of-the-kind"),
    ViewOnly("view-only"),
    PhoneLocationOff("phone-location-off"),
    PhonePermissionMissing("phone-permission-missing"),
    OwnLocationNotUsed("own-location-not-used"),
    WaitingForPhone("waiting-for-phone"),
    AppTooOld("app-too-old"),
    NoAndroidPhone("no-android-phone"),
    SharedDevice("shared-device"),
    PersonPaused("person-paused"),
    PersonNotSharing("person-not-sharing"),
    PersonNotShown("person-not-shown"),
    PersonLocationOff("person-location-off"),
}

/** The caller's switch "Use my location for my own reminders". */
data class OwnLocationForReminders(
    val on: Boolean,
    /** Why the caller can't switch it on here; null when they can. */
    val blockedBy: OwnLocationBlock?,
)

enum class OwnLocationBlock { ViewOnly, ChildWithoutControl, SharedDevice }

/** The caller's reminders in the server's order, by group and the newest first, with the switch they need. */
data class ReminderList(
    val reminders: List<Reminder>,
    val ownLocation: OwnLocationForReminders,
)

/** A reminder to add. */
data class ReminderDraft(
    val text: String,
    val memberId: String,
    val moment: ReminderMoment,
    val place: ReminderPlace,
    val repeat: ReminderRepeat,
    val link: StoredLink? = null,
)

/** A reminder's change: the fields left null stay as they are. */
data class ReminderChanges(
    val text: String? = null,
    val memberId: String? = null,
    val moment: ReminderMoment? = null,
    val place: ReminderPlace? = null,
    val repeat: ReminderRepeat? = null,
    val link: FieldChange<StoredLink>? = null,
)
