package com.nothomealone.location.turnon

import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.LocationSwitchChange
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext

/** Turns location on as the member answered; nothing is saved before. */
class TurnOnLocation(
    private val repository: LocationRepository,
) {
    /**
     * On for exactly [whoWillSee]. A "Share for a while" asked for comes first, and goes again if location doesn't turn
     * on: the other way round, the switch would already have ended shares that can't be brought back.
     */
    suspend fun turnOn(
        turnOnFor: TurnOnFor,
        whoWillSee: WhoWillSee,
    ) {
        val started =
            (turnOnFor as? TurnOnFor.Share)
                ?.takeIf { whoWillSee.startsShare }
                ?.let { repository.shareForAWhile(it.memberIds, it.until) }
        var turnedOn = false
        try {
            repository.changeSwitch(
                LocationSwitchChange.On(
                    shareWith = whoWillSee.memberIds,
                    temporaryShareIds = whoWillSee.temporaryShareIds + listOfNotNull(started?.id),
                    integrationsMayKnow = if (turnOnFor == TurnOnFor.Integrations) true else null,
                ),
            )
            turnedOn = true
        } finally {
            // Also when the screen closed meanwhile: a share left behind would show the member once location is on.
            if (!turnedOn && started != null) withContext(NonCancellable) { end(started.id) }
        }
    }

    /** Why the switch failed is what the member needs to know, not a failed clean-up after it. */
    private suspend fun end(shareId: String) {
        try {
            repository.endTemporaryShare(shareId)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The switch's own failure is told.
        }
    }
}
