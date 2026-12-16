package com.nothomealone.auth

import com.nothomealone.data.api.TokenProvider
import com.nothomealone.platform.SecureStore
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The session's bearer token, kept only in the [SecureStore] and read from it once per process, so a
 * request doesn't decrypt it again (docs/mobile-app/decisions/0006, architecture 0007).
 */
class BearerTokenStore(
    private val secureStore: SecureStore,
) : TokenProvider,
    SignOutCleaner {
    private val lock = Mutex()
    private var cached: String? = null
    private var loaded = false

    override suspend fun bearerToken(): String? =
        lock.withLock {
            if (!loaded) {
                cached = secureStore.get(TOKEN)
                loaded = true
            }
            cached
        }

    suspend fun save(token: String) =
        lock.withLock {
            secureStore.put(TOKEN, token)
            cached = token
            loaded = true
        }

    override suspend fun clear() =
        lock.withLock {
            cached = null
            loaded = true
            secureStore.remove(TOKEN)
        }

    private companion object {
        const val TOKEN = "bearer_token"
    }
}
