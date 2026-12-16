package com.nothomealone.auth

import com.nothomealone.platform.SecureStore

/** A [SecureStore] in memory that counts its reads. */
class FakeSecureStore(
    initial: Map<String, String> = emptyMap(),
) : SecureStore {
    val secrets = initial.toMutableMap()
    var reads = 0
        private set

    override suspend fun get(name: String): String? {
        reads++
        return secrets[name]
    }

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
