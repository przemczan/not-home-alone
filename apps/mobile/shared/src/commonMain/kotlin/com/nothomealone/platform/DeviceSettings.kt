package com.nothomealone.platform

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first

/**
 * The phone's own settings, in a plain DataStore: nothing here is secret (docs/mobile-app/decisions/0006).
 * The server's address and that someone signed in survive signing out; the signed-in profile, the bar and the app lock don't.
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

    /** Whether someone has ever signed in on this phone. */
    suspend fun hasSignedIn(): Boolean = dataStore.data.first()[HAS_SIGNED_IN] == true

    suspend fun setHasSignedIn() {
        dataStore.edit { preferences -> preferences[HAS_SIGNED_IN] = true }
    }

    /** The signed-in member's bar as JSON, so the app opens with it, offline too. */
    suspend fun memberBar(): String? = dataStore.data.first()[MEMBER_BAR]

    suspend fun setMemberBar(json: String?) = set(MEMBER_BAR, json)

    /** When the app lock locks again, by the name of its [com.nothomealone.applock.LockAgain]; null while it is off. */
    suspend fun appLockAgain(): String? = dataStore.data.first()[APP_LOCK_AGAIN]

    suspend fun setAppLockAgain(name: String?) = set(APP_LOCK_AGAIN, name)

    private suspend fun set(
        key: Preferences.Key<String>,
        value: String?,
    ) {
        dataStore.edit { preferences -> if (value == null) preferences.remove(key) else preferences[key] = value }
    }

    private companion object {
        val SERVER_HOST = stringPreferencesKey("server_host")
        val SIGNED_IN_PROFILE = stringPreferencesKey("signed_in_profile")
        val HAS_SIGNED_IN = booleanPreferencesKey("has_signed_in")
        val MEMBER_BAR = stringPreferencesKey("member_bar")
        val APP_LOCK_AGAIN = stringPreferencesKey("app_lock_again")
    }
}
