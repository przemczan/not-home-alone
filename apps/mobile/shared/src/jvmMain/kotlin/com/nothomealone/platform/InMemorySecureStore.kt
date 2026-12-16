package com.nothomealone.platform

/** A [SecureStore] for the desktop JVM's tests: kept in memory, gone with the process. */
class InMemorySecureStore : SecureStore {
    private val secrets = mutableMapOf<String, String>()

    override suspend fun get(name: String): String? = secrets[name]

    override suspend fun put(
        name: String,
        value: String,
    ) {
        secrets[name] = value
    }

    override suspend fun remove(name: String) {
        secrets.remove(name)
    }
}
