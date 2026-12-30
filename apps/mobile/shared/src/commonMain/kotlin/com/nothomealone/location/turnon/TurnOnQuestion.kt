package com.nothomealone.location.turnon

import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.sharing.YourSharing
import kotlinx.serialization.Serializable
import kotlin.time.Instant

/** What the member turns their location on from; serializable, as the step that asks takes it in its route. */
@Serializable
sealed interface TurnOnFor {
    /** The switch, or "Turn on location" on the map. */
    @Serializable
    data object Switch : TurnOnFor

    /** Someone turned on under "Who sees you". */
    @Serializable
    data class Person(
        val memberId: String,
    ) : TurnOnFor

    @Serializable
    data object Integrations : TurnOnFor

    /** A reminder about themselves, already saved. */
    @Serializable
    data class Reminder(
        val text: String,
    ) : TurnOnFor

    /** A "Share for a while" to start with it, until [until], or until it is ended when null. */
    @Serializable
    data class Share(
        val memberIds: List<String>,
        val until: Instant?,
    ) : TurnOnFor

    /** A check-in to [memberIds], sent once location is on. */
    @Serializable
    data class CheckIn(
        val memberIds: List<String>,
    ) : TurnOnFor
}

/** Exactly who sees the member once location is on. */
data class WhoWillSee(
    val memberIds: List<String> = emptyList(),
    /** The running "Share for a while" that go on; the others end. */
    val temporaryShareIds: List<String> = emptyList(),
    /** Whether the "Share for a while" asked for starts. */
    val startsShare: Boolean = false,
) {
    val someone: Boolean get() = memberIds.isNotEmpty() || temporaryShareIds.isNotEmpty() || startsShare
}

/** The ways offered to answer who will see the member. */
enum class TurnOnChoice {
    /** Those chosen earlier, with whom this is for. */
    Earlier,

    /** Only whom this is for. */
    Only,
    Nobody,
}

/** What needs the member's location beside the people who see them. */
data class LocationUses(
    val reminders: Int = 0,
    val integrations: Boolean = false,
) {
    val any: Boolean get() = reminders > 0 || integrations
}

/** Whether integrations are told something of the member while their location is on; an older yes needs [someoneSees]. */
fun ConnectionsChoice.toldWhileOn(someoneSees: Boolean): Boolean =
    mayKnow && connections.isNotEmpty() && places.isNotEmpty() && (withoutSharing || someoneSees)

/**
 * The one question before location turns on, from wherever: who will see the member, by name, or nobody
 * (docs/location/decisions/0012-one-location-switch.md#turning-on). [asked] is their sharing when it opened, so the
 * names don't change while they are read.
 */
data class TurnOnQuestion(
    val turnOnFor: TurnOnFor,
    val asked: YourSharing,
    /** The reminders about the member that need their location. */
    val reminders: Int = 0,
    /** What integrations may know; null where there is no such choice. */
    val integrations: ConnectionsChoice? = null,
) {
    private val newMemberIds = listOfNotNull((turnOnFor as? TurnOnFor.Person)?.memberId)
    private val startsShare = turnOnFor is TurnOnFor.Share
    private val hasEarlier = asked.chosen.isNotEmpty() || asked.temporaryShares.isNotEmpty()
    private val hasNew = startsShare || newMemberIds.isNotEmpty()

    /** The one picked when it opens. */
    val pickedFirst: TurnOnChoice =
        when {
            hasNew && !hasEarlier -> TurnOnChoice.Only
            startsShare -> if (asked.mode == YourLocationMode.Paused) TurnOnChoice.Earlier else TurnOnChoice.Only
            hasNew -> TurnOnChoice.Earlier
            hasEarlier && (turnOnFor == TurnOnFor.Switch || asked.mode != YourLocationMode.Off) -> TurnOnChoice.Earlier
            else -> TurnOnChoice.Nobody
        }

    /** The ways offered, in their order: the one picked first at the top, except "Nobody", which stays last. */
    val choices: List<TurnOnChoice> =
        buildList {
            if (hasEarlier) add(TurnOnChoice.Earlier)
            if (hasNew) add(if (pickedFirst == TurnOnChoice.Only) 0 else size, TurnOnChoice.Only)
            add(TurnOnChoice.Nobody)
        }

    fun whoWillSee(choice: TurnOnChoice): WhoWillSee =
        when (choice) {
            TurnOnChoice.Earlier -> {
                WhoWillSee(
                    memberIds = (newMemberIds + asked.chosen.map { it.id }).distinct(),
                    temporaryShareIds = asked.temporaryShares.map { it.id },
                    startsShare = startsShare,
                )
            }

            TurnOnChoice.Only -> {
                WhoWillSee(memberIds = newMemberIds, startsShare = startsShare)
            }

            TurnOnChoice.Nobody -> {
                WhoWillSee()
            }
        }

    /** Whether location is on for exactly [whoWillSee] already, so the phone's permission is all that is asked for. */
    fun isAlready(whoWillSee: WhoWillSee): Boolean =
        turnOnFor == TurnOnFor.Switch &&
            asked.mode == YourLocationMode.On &&
            whoWillSee.memberIds.toSet() == asked.chosen.map { it.id }.toSet() &&
            whoWillSee.temporaryShareIds.toSet() == asked.temporaryShares.map { it.id }.toSet()

    /** Whether the phone has something to send for once location is on for [whoWillSee]. */
    fun phoneSends(whoWillSee: WhoWillSee): Boolean =
        whoWillSee.someone ||
            turnOnFor is TurnOnFor.Reminder ||
            turnOnFor == TurnOnFor.Integrations ||
            usesWhen(someoneSees = false).any

    /** What works again once location is on, by whether [someoneSees] the member then. */
    fun usesWhen(someoneSees: Boolean): LocationUses = LocationUses(reminders, integrations?.toldWhileOn(someoneSees) == true)
}
