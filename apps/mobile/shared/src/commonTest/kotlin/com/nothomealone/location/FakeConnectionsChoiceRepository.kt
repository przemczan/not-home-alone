package com.nothomealone.location

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.ConnectionsChoiceRepository
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow

/** The member's choice about connections, or a Child's, in memory; null as an older server, which has no such choice. */
class FakeConnectionsChoiceRepository(
    choice: ConnectionsChoice? = null,
) : ConnectionsChoiceRepository {
    val state = MutableStateFlow<LoadState<ConnectionsChoice?>>(LoadState.Content(choice, LocationStates.LOADED_AT))
    val calls = mutableListOf<String>()

    /** What saving throws while set, as the server refusing it or the phone offline. */
    var failure: Exception? = null

    /** While set, saving waits for it before it answers, as a slow server. */
    var answer: CompletableDeferred<Unit>? = null

    override fun choice(childId: String?): Flow<LoadState<ConnectionsChoice?>> = state

    override suspend fun refresh(childId: String?) {
        calls += "refresh ${childId ?: "me"}"
    }

    override suspend fun setMayKnow(
        mayKnow: Boolean,
        childId: String?,
    ) {
        calls += "setMayKnow ${childId ?: "me"} $mayKnow"
        answer?.await()
        failure?.let { throw it }
        val choice = checkNotNull((state.value as LoadState.Content).data)
        state.value =
            LoadState.Content(choice.copy(mayKnow = mayKnow, withoutSharing = mayKnow && childId == null), LocationStates.LOADED_AT)
    }
}
