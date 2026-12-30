package com.nothomealone.location.turnon

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.sharing.YourSharing
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow

/** Makes a [TurnOnModel] for each place that asks, all reading the same about the member. */
class TurnOnModels(
    private val repository: LocationRepository,
    private val sharing: Flow<LoadState<YourSharing>>,
    /** How many reminders about the member need their location; 0 until that is known. */
    private val reminders: Flow<Int>,
    /** What integrations may know; null until that is known, and where there is no such choice. */
    private val integrations: Flow<ConnectionsChoice?>,
) {
    fun modelIn(scope: CoroutineScope): TurnOnModel = TurnOnModel(TurnOnLocation(repository), sharing, reminders, integrations, scope)
}
