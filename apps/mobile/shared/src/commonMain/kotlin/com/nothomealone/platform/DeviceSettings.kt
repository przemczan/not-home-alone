package com.nothomealone.platform

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first

/**
 * The phone's own settings, in a plain DataStore: nothing here is secret (docs/mobile-app/decisions/0006).
 * The server's address survives signing out; the signed-in profile doesn't.
 */
class DeviceSettings(
    private val dataStore: DataStore<Preferences>,
) {
    /** The host of the family's server, as [com.nothomealone.auth.ServerAddress] keeps it. */
    suspend fun serverHost(): String? = dataStore.data.first()[SERVER_HOST]

    suspend fun setServerHost(host: String?) = set(SERVER_HOST, host)

    /** The signed-in member and family as JSON, so the app opens signed in while offline. */
    suspend fun signedInProfile(): String? = dataStore.data.first()[SIGNED_IN_PROFILE]

    suspend fun setSignedInProfile(json: String?) = set(SIGNED_IN_PROFILE, json)

    private suspend fun set(
        key: Preferences.Key<String>,
        value: String?,
    ) {
        dataStore.edit { preferences -> if (value == null) preferences.remove(key) else preferences[key] = value }
    }

    private companion object {
        val SERVER_HOST = stringPreferencesKey("server_host")
        val SIGNED_IN_PROFILE = stringPreferencesKey("signed_in_profile")
    }
}
