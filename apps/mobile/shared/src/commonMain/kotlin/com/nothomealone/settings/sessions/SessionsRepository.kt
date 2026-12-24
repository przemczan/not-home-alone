package com.nothomealone.settings.sessions

import com.nothomealone.api.models.ListOwnSessions200ResponseSessionsInner
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.settings.SettingsQueries
import kotlinx.coroutines.flow.Flow

/** The member's own sessions: loading them, and ending one or all of them. */
interface SessionsRepository {
    /** As the server lists them, last used first. */
    val sessions: Flow<LoadState<List<OwnSession>>>

    suspend fun refresh()

    /** Throws the `not-found` problem for a session that has already ended, or isn't the member's. */
    suspend fun endSession(sessionId: String)

    /** Ends every session of the member's, this phone's too: the token no longer works afterwards. */
    suspend fun endAllSessions()
}

class ApiSessionsRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : SessionsRepository {
    // Made once, so the screen collecting it again on recomposition doesn't load again after an error.
    override val sessions: Flow<LoadState<List<OwnSession>>> =
        queryCache.observe(SettingsQueries.SESSIONS) {
            signedInApi
                .api()
                .listOwnSessions()
                .body()
                .sessions
                .map { it.toOwnSession() }
        }

    override suspend fun refresh() = queryCache.refresh(SettingsQueries.SESSIONS)

    override suspend fun endSession(sessionId: String) {
        signedInApi.api().endOwnSession(sessionId)
        // The answer has no body, so the list loads again rather than being patched.
        queryCache.invalidate(SettingsQueries.SESSIONS)
    }

    override suspend fun endAllSessions() {
        signedInApi.api().endAllOwnSessions()
    }
}

internal fun ListOwnSessions200ResponseSessionsInner.toOwnSession(): OwnSession =
    OwnSession(
        id = id,
        current = current,
        app = client == ListOwnSessions200ResponseSessionsInner.Client.app,
        sharedDevice = sharedDevice,
        userAgent = userAgent,
        ip = ip,
        signedInAt = signedInAt,
        lastUsedAt = lastUsedAt,
        endsAt = endsAt,
    )
