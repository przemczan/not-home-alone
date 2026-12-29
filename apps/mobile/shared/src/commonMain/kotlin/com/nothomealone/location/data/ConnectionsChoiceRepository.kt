package com.nothomealone.location.data

import com.nothomealone.api.models.SetOwnConnectionsChoiceRequest
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.isNotFound
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow

/**
 * Whether connections may know which ticked places the caller is at, or, for a Parent, [childId] is, a Child without
 * control, through the QueryCache. A change fails as the generated API does.
 */
interface ConnectionsChoiceRepository {
    /**
     * Content of null where there is no such choice to show: the server is older than it, or the Child decides about
     * their own location.
     */
    fun choice(childId: String? = null): Flow<LoadState<ConnectionsChoice?>>

    /** "Try again" on that choice, and reading again what connections are told now. */
    suspend fun refresh(childId: String? = null)

    /** Sets that choice; [choice] shows the server's answer. The caller's own yes covers sending without sharing too. */
    suspend fun setMayKnow(
        mayKnow: Boolean,
        childId: String? = null,
    )
}

class ApiConnectionsChoiceRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    /** After the caller's own change: the phone may have to start sending for it, or stop. */
    private val onOwnChanged: () -> Unit,
) : ConnectionsChoiceRepository {
    override fun choice(childId: String?): Flow<LoadState<ConnectionsChoice?>> =
        queryCache.observe(LocationQueries.connectionsChoice(childId)) {
            val api = signedInApi.api()
            try {
                (if (childId == null) api.getOwnConnectionsChoice() else api.getConnectionsChoiceOf(childId)).body().toConnectionsChoice()
            } catch (refused: ApiProblemException) {
                // An older server has no such route; a Child who decides chooses alone.
                if (refused.isNotFound() || (childId != null && isForbidden(refused))) null else throw refused
            }
        }

    override suspend fun refresh(childId: String?) = queryCache.refresh(LocationQueries.connectionsChoice(childId))

    // The answer is the choice whole, so it shows without loading again.
    override suspend fun setMayKnow(
        mayKnow: Boolean,
        childId: String?,
    ) {
        val api = signedInApi.api()
        val request = SetOwnConnectionsChoiceRequest(mayKnow)
        val saved = if (childId == null) api.setOwnConnectionsChoice(request) else api.setConnectionsChoiceOf(childId, request)
        queryCache.put<ConnectionsChoice?>(LocationQueries.connectionsChoice(childId), saved.body().toConnectionsChoice())
        if (childId == null) onOwnChanged()
    }
}
