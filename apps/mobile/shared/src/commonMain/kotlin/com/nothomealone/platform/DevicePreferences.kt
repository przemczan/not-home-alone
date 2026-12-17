package com.nothomealone.platform

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

/**
 * This phone's own choices (docs/mobile-app/decisions/0019), in a plain DataStore of their own: the theme,
 * the language chosen for this phone, and the app version the newer-app banner was hidden for. Signing out
 * keeps them all: they are the phone's, not the account's.
 */
class DevicePreferences(
    private val dataStore: DataStore<Preferences>,
) {
    /** Auto, the default, follows the system's dark theme. */
    val themeMode: Flow<ThemeMode> =
        read(THEME_MODE).map { name -> ThemeMode.entries.firstOrNull { it.name == name } ?: ThemeMode.Auto }

    suspend fun setThemeMode(mode: ThemeMode) = set(THEME_MODE, mode.name.takeUnless { mode == ThemeMode.Auto })

    /**
     * The language chosen for this phone, as an ISO 639-1 code; null follows the profile. Settings changes it
     * through [com.nothomealone.language.AppLanguage], which keeps Android's per-app language in step.
     */
    val languageOverride: Flow<String?> = read(LANGUAGE_OVERRIDE)

    suspend fun setLanguageOverride(language: String?) = set(LANGUAGE_OVERRIDE, language)

    /** The app version whose newer-app banner the member hid (design 12.3); null while never hidden. */
    val newerAppBannerHiddenFor: Flow<String?> = read(NEWER_APP_BANNER_HIDDEN_FOR)

    suspend fun hideNewerAppBanner(appVersion: String) = set(NEWER_APP_BANNER_HIDDEN_FOR, appVersion)

    /**
     * Whether a shopping list's Bought group is open (design 6.2), as the web's Show bought items is
     * remembered on its device: one choice for every list; open, so an item just ticked stays in sight to be
     * unticked, until the member closes it. An "open" kept from when it started closed opens it too.
     */
    val shoppingBoughtOpen: Flow<Boolean> = read(SHOPPING_BOUGHT_OPEN).map { it != CLOSED }

    suspend fun setShoppingBoughtOpen(open: Boolean) = set(SHOPPING_BOUGHT_OPEN, CLOSED.takeUnless { open })

    /**
     * Whether the in-context notification ask (design 1.7) was shown on this phone: once, after the first
     * sign-in, and never again by itself (docs/mobile-app/decisions/0020).
     */
    val notificationAskShown: Flow<Boolean> = read(NOTIFICATION_ASK_SHOWN).map { it == SHOWN }

    suspend fun setNotificationAskShown() = set(NOTIFICATION_ASK_SHOWN, SHOWN)

    private fun read(key: Preferences.Key<String>): Flow<String?> = dataStore.data.map { it[key] }.distinctUntilChanged()

    private suspend fun set(
        key: Preferences.Key<String>,
        value: String?,
    ) {
        dataStore.edit { preferences -> if (value == null) preferences.remove(key) else preferences[key] = value }
    }

    private companion object {
        val THEME_MODE = stringPreferencesKey("theme_mode")
        val LANGUAGE_OVERRIDE = stringPreferencesKey("language_override")
        val NEWER_APP_BANNER_HIDDEN_FOR = stringPreferencesKey("newer_app_banner_hidden_for")
        val SHOPPING_BOUGHT_OPEN = stringPreferencesKey("shopping_bought_open")
        val NOTIFICATION_ASK_SHOWN = stringPreferencesKey("notification_ask_shown")
        const val CLOSED = "closed"
        const val SHOWN = "shown"
    }
}
