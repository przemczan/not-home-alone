package com.nothomealone.platform

/**
 * Secrets kept encrypted on the phone, by name (docs/mobile-app/decisions/0006). It holds the bearer
 * token and nothing else of the session; on Android, AndroidSecureStore backs it with a Keystore key.
 */
interface SecureStore {
    /** The secret named [name], or null when none is kept. */
    suspend fun get(name: String): String?

    suspend fun put(
        name: String,
        value: String,
    )

    suspend fun remove(name: String)
}
