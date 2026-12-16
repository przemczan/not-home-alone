package com.nothomealone.auth

import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class BearerTokenStoreTest {
    @Test
    fun readsTheKeptTokenOnlyOnce() =
        runTest {
            val secure = FakeSecureStore(mapOf("bearer_token" to "tok-1"))
            val store = BearerTokenStore(secure)

            assertEquals("tok-1", store.bearerToken())
            assertEquals("tok-1", store.bearerToken())
            assertEquals(1, secure.reads)
        }

    @Test
    fun noTokenWhenNoneIsKept() =
        runTest {
            val secure = FakeSecureStore()
            val store = BearerTokenStore(secure)

            assertNull(store.bearerToken())
            assertNull(store.bearerToken())
            assertEquals(1, secure.reads)
        }

    @Test
    fun saveKeepsTheTokenInTheSecureStoreAndAnswersItWithoutReading() =
        runTest {
            val secure = FakeSecureStore()
            val store = BearerTokenStore(secure)

            store.save("tok-2")

            assertEquals("tok-2", store.bearerToken())
            assertEquals(mapOf("bearer_token" to "tok-2"), secure.secrets)
            assertEquals(0, secure.reads)
        }

    @Test
    fun clearForgetsTheTokenEverywhere() =
        runTest {
            val secure = FakeSecureStore(mapOf("bearer_token" to "tok-1"))
            val store = BearerTokenStore(secure)
            store.bearerToken()

            store.clear()

            assertNull(store.bearerToken())
            assertEquals(emptyMap(), secure.secrets)
        }
}
