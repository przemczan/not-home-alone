package com.nothomealone.location.data

/** All a connection such as Home Assistant learns of where a member is (docs/integrations/home-assistant.md#home-or-away). */
enum class HomeOrAway { Home, Away, Unknown }

/** Why connections are told [HomeOrAway.Unknown], which they never learn themselves. */
enum class UnknownBecause {
    NotSharing,
    Paused,
    SharesWithNobody,

    /** No place is marked as Home. */
    NoHome,
    LocationOff,
    NoRecentPosition,
    PositionNotPrecise,
}

/** A member's choice "Connections may know when I'm home". */
data class HomeOrAwayChoice(
    /** Whether connections may know; false until chosen. */
    val connectionsMayKnow: Boolean,
    /** A Child without control: a Parent chooses for them. */
    val parentDecides: Boolean,
    /** What connections are told now; null while they may not know. */
    val state: HomeOrAway?,
    /** Why they are told [HomeOrAway.Unknown]; null for any other state. */
    val unknownBecause: UnknownBecause?,
    /** The names of the connections that may know who is home now. */
    val connections: List<String>,
)
