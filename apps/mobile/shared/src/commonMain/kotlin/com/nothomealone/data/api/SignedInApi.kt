package com.nothomealone.data.api

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.auth.SessionState
import io.ktor.client.HttpClient
import kotlinx.coroutines.flow.StateFlow

/** The generated API on the server the member is signed in to, for the data the screens load. */
class SignedInApi(
    private val httpClient: HttpClient,
    private val session: StateFlow<SessionState>,
) {
    /** The API on the signed-in server; fails with [NotSignedInException] while signed out. */
    fun api(): DefaultApi = api { origin, client -> DefaultApi(origin, client) }

    /**
     * An API [make]s on the signed-in server's origin and the app's client: a module's own subclass of the
     * generated one, for a request it can't send. Fails with [NotSignedInException] while signed out.
     */
    fun <T> api(make: (origin: String, httpClient: HttpClient) -> T): T {
        val signedIn = session.value as? SessionState.SignedIn ?: throw NotSignedInException()
        return make(signedIn.server.origin, httpClient)
    }
}

/** A load asked for while signed out, such as in the moment the session ends. */
class NotSignedInException : IllegalStateException("Not signed in")
