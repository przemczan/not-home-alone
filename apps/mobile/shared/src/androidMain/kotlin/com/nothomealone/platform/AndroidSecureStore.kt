package com.nothomealone.platform

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStoreFile
import com.google.crypto.tink.Aead
import com.google.crypto.tink.integration.android.AndroidKeystoreKmsClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.ProviderException
import javax.crypto.KeyGenerator

/**
 * The [SecureStore] on Android (docs/mobile-app/decisions/0006): each secret is encrypted with [aead]
 * and kept in its own DataStore file, which the app's backup rules leave out of backups and device
 * transfers. The secret's name is the associated data, so a value can't be moved to another name.
 */
class AndroidSecureStore(
    private val dataStore: DataStore<Preferences>,
    private val aead: Aead,
) : SecureStore {
    override suspend fun get(name: String): String? {
        val sealed = dataStore.data.first()[keyOf(name)] ?: return null
        return withContext(Dispatchers.IO) {
            try {
                aead.decrypt(Base64.decode(sealed, Base64.NO_WRAP), name.encodeToByteArray()).decodeToString()
            } catch (_: GeneralSecurityException) {
                // The key is gone, such as after the phone's lock screen was reset: as if nothing were kept.
                null
            } catch (_: IllegalArgumentException) {
                null
            }
        }
    }

    override suspend fun put(
        name: String,
        value: String,
    ) {
        val sealed =
            withContext(Dispatchers.IO) {
                Base64.encodeToString(aead.encrypt(value.encodeToByteArray(), name.encodeToByteArray()), Base64.NO_WRAP)
            }
        dataStore.edit { it[keyOf(name)] = sealed }
    }

    override suspend fun remove(name: String) {
        dataStore.edit { it.remove(keyOf(name)) }
    }

    private fun keyOf(name: String) = stringPreferencesKey(name)

    companion object {
        /** The DataStore file's name; res/xml/backup_rules.xml and data_extraction_rules.xml name it too. */
        const val FILE_NAME = "secure_store"

        private const val KEY_ALIAS = "nothomealone_secure_store"
        private const val KEY_URI = "android-keystore://$KEY_ALIAS"
        private const val KEY_SIZE_BITS = 256

        /** The store over its own file, with a Keystore key made on first use. */
        fun create(context: Context): AndroidSecureStore =
            AndroidSecureStore(
                dataStore = PreferenceDataStoreFactory.create { context.preferencesDataStoreFile(FILE_NAME) },
                aead = keystoreAead(context),
            )

        /**
         * A Tink [Aead] over a non-exportable AES-256-GCM key in the Android Keystore, in StrongBox when
         * the phone has one.
         */
        private fun keystoreAead(context: Context): Aead {
            if (!keyExists()) generateKey(strongBox = hasStrongBox(context))
            return AndroidKeystoreKmsClient().getAead(KEY_URI)
        }

        private fun hasStrongBox(context: Context): Boolean =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
                context.packageManager.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE)

        private fun keyExists(): Boolean = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.containsAlias(KEY_ALIAS)

        private fun generateKey(strongBox: Boolean) {
            try {
                KeyGenerator
                    .getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
                    .apply { init(keySpec(strongBox)) }
                    .generateKey()
            } catch (unavailable: ProviderException) {
                // StrongBoxUnavailableException (API 28) is a ProviderException: such a phone falls back
                // to its regular Keystore.
                if (!strongBox) throw unavailable
                generateKey(strongBox = false)
            }
        }

        private fun keySpec(strongBox: Boolean): KeyGenParameterSpec =
            KeyGenParameterSpec
                .Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(KEY_SIZE_BITS)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .apply { if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) setIsStrongBoxBacked(true) }
                .build()
    }
}
