package com.nothomealone.location.data

import kotlin.time.Instant

/** The member's own sharing settings (docs/location/api.md, Sharing settings), as the server keeps them. */
data class SharingSettings(
    /** The members chosen to share with; for a Child without control, only the other Children chosen. */
    val shareWith: List<String>,
    /** The end of a pause as last set; it may have passed, as the server keeps it until the next change. */
    val pausedUntil: Instant?,
    val stopped: Boolean,
    /** The "Share my location for a while" that hadn't ended when loaded, oldest first. */
    val temporaryShares: List<TemporaryShare>,
    /** Whom the member's check-ins go to unless they pick others. */
    val checkInRecipients: List<String>,
    /** How many days of positions the family keeps, as an admin set it; 0 keeps the newest only. */
    val historyDays: Int,
    /** For a Child only: whether a Parent lets them decide about their own location; null for a Parent. */
    val decidesOwnLocation: Boolean?,
    /** The other members with view or edit on Location: the only ones a list may add, as the server refuses the others. */
    val membersWithAccess: Set<String>,
) {
    /** These settings with [change] made, as the server keeps them once it accepts it. */
    fun with(change: SharingChange): SharingSettings =
        copy(
            shareWith = change.shareWith,
            pausedUntil = change.pausedUntil,
            stopped = change.stopped,
            checkInRecipients = change.checkInRecipients,
        )
}

/** "Share my location for a while": [memberIds] see the member from [from] until [until], or until it is ended when null. */
data class TemporaryShare(
    val id: String,
    val memberIds: List<String>,
    val from: Instant,
    val until: Instant?,
)

/** The settings a change replaces, whole, as `PUT /api/v1/location/sharing` takes them. */
data class SharingChange(
    val shareWith: List<String>,
    val pausedUntil: Instant?,
    val stopped: Boolean,
    val checkInRecipients: List<String>,
)
