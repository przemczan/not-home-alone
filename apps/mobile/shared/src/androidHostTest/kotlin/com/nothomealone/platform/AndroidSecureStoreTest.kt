package com.nothomealone.platform

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStoreFile
import androidx.test.core.app.ApplicationProvider
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeysetHandle
import com.google.crypto.tink.RegistryConfiguration
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.aead.PredefinedAeadParameters
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// Robolectric has no AndroidKeyStore, so the store gets a software Tink key; the Keystore wiring itself
// is checked on a device (docs/mobile-app/decisions/0010).
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class AndroidSecureStoreTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val file = context.preferencesDataStoreFile(AndroidSecureStore.FILE_NAME)
    private lateinit var store: AndroidSecureStore
    private val dataStore = PreferenceDataStoreFactory.create(scope = scope) { file }

    @Before
    fun setUp() {
        AeadConfig.register()
        val aead =
            KeysetHandle
                .generateNew(PredefinedAeadParameters.AES256_GCM)
                .getPrimitive(RegistryConfiguration.get(), Aead::class.java)
        store = AndroidSecureStore(dataStore, aead)
    }

    @After
    fun tearDown() {
        scope.cancel()
        file.delete()
    }

    @Test
    fun keepsAndReadsASecret() =
        runBlocking {
            store.put("bearer_token", "tok-secret-123")

            assertEquals("tok-secret-123", store.get("bearer_token"))
        }

    @Test
    fun answersNullForANameNeverKept() =
        runBlocking {
            assertNull(store.get("missing"))
        }

    @Test
    fun putReplacesAndRemoveForgets() =
        runBlocking {
            store.put("bearer_token", "one")
            store.put("bearer_token", "two")
            assertEquals("two", store.get("bearer_token"))

            store.remove("bearer_token")

            assertNull(store.get("bearer_token"))
        }

    @Test
    fun theFileNeverHoldsThePlaintext() =
        runBlocking {
            store.put("bearer_token", "tok-secret-123")
            // The DataStore writes through its own scope: reading it back waits for the write.
            dataStore.data.first()

            val bytes = file.readBytes()

            assertTrue(bytes.isNotEmpty())
            assertFalse(String(bytes, Charsets.ISO_8859_1).contains("tok-secret-123"))
        }

    @Test
    fun aValueUnderOneNameCannotBeReadAsAnother() =
        runBlocking {
            store.put("bearer_token", "tok-secret-123")
            val sealed = dataStore.data.first()[stringPreferencesKey("bearer_token")]!!
            dataStore.edit { it[stringPreferencesKey("other")] = sealed }

            assertNull(store.get("other"))
            assertEquals("tok-secret-123", store.get("bearer_token"))
        }

    @Test
    fun aGarbledValueReadsAsNothing() =
        runBlocking {
            dataStore.edit { it[stringPreferencesKey("bearer_token")] = "not base64 !!" }

            assertNull(store.get("bearer_token"))
        }

    @Test
    fun aKeyThatIsGoneReadsAsNothing() =
        runBlocking {
            store.put("bearer_token", "tok-secret-123")
            val otherKey =
                KeysetHandle
                    .generateNew(PredefinedAeadParameters.AES256_GCM)
                    .getPrimitive(RegistryConfiguration.get(), Aead::class.java)

            assertNull(AndroidSecureStore(dataStore, otherKey).get("bearer_token"))
        }
}
