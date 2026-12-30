package com.nothomealone.location.data

/** All a connection such as Home Assistant learns of a member and a ticked place. */
enum class ToldOfPlace { At, NotAt, Unknown }

/** Why connections are told "unknown" for every ticked place, which they never learn themselves. */
enum class UnknownBecause {
    NoPlaceTicked,
    ViewOnly,

    /** They pause or don't share, and allowed it only for what they share. */
    NotSharing,
    NoApp,
    AppTooOld,
    WaitingForPhone,
    LocationOff,
    NoRecentPosition,
}

/** A place a Parent ticked for connections, and what they are told of the member there; null while that isn't known. */
data class TickedPlace(
    val name: String,
    val told: ToldOfPlace? = null,
)

/**
 * A member's choice whether connections may know which ticked places they are at
 * (docs/integrations/decisions/0008-places-for-connections.md#the-choice).
 */
data class ConnectionsChoice(
    /** Off until chosen. */
    val mayKnow: Boolean,
    /**
     * Whether it covers the phone sending while nobody sees the member: with the one location switch while location is On,
     * on an older server also while sharing is paused or off.
     */
    val withoutSharing: Boolean,
    /** A Child without control: a Parent chooses for them. */
    val parentDecides: Boolean,
    /** The names of the connections and webhooks that ask for it now. */
    val connections: List<String>,
    val places: List<TickedPlace>,
    /** Null while the choice is off, or when connections are told something. */
    val unknownBecause: UnknownBecause?,
) {
    /** Whether the member allowed it only for what they share, before it could cover more. */
    val isEarlierYes: Boolean get() = mayKnow && !withoutSharing && !parentDecides

    /** Whether a phone is to send for connections while the member doesn't share, once it can. */
    val goesOnWithoutSharing: Boolean
        get() = mayKnow && withoutSharing && places.isNotEmpty() && connections.isNotEmpty()

    /** What the member's phone does for connections while they don't share; null when that can't be told. */
    val sendsWithoutSharing: Boolean?
        get() =
            when {
                !goesOnWithoutSharing -> false
                unknownBecause == null -> true
                unknownBecause == UnknownBecause.LocationOff || unknownBecause == UnknownBecause.NoRecentPosition -> null
                else -> false
            }
}
