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
 * the language chosen for this phone, the app version Today's word of a newer app was hidden for, whether App
 * updates offers betas, the shopping list "Just say it" last added to, and how the calendar was left. Signing out keeps them all: they are the phone's, not the account's.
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

    /** The app version on which the member hid Today's word of a newer app; null while never hidden. */
    val newerAppBannerHiddenFor: Flow<String?> = read(NEWER_APP_BANNER_HIDDEN_FOR)

    suspend fun hideNewerAppBanner(appVersion: String) = set(NEWER_APP_BANNER_HIDDEN_FOR, appVersion)

    /** Whether App updates offers this phone the app's betas; the server's own betas are a setting of the server. */
    val includeAppBetas: Flow<Boolean> = read(INCLUDE_APP_BETAS).map { it == ON }

    suspend fun setIncludeAppBetas(include: Boolean) = set(INCLUDE_APP_BETAS, ON.takeIf { include })

    /**
     * Whether a shopping list's Bought group is open, as the web's Show bought items is
     * remembered on its device: one choice for every list; folded until the member opens it.
     */
    val shoppingBoughtOpen: Flow<Boolean> = read(SHOPPING_BOUGHT_OPEN).map { it == OPEN }

    suspend fun setShoppingBoughtOpen(open: Boolean) = set(SHOPPING_BOUGHT_OPEN, OPEN.takeIf { open })

    /** The shopping list "Just say it" last added an item to, by id, which it picks first; null before the first one. */
    val lastJustSayItList: Flow<String?> = read(LAST_JUST_SAY_IT_LIST)

    suspend fun setLastJustSayItList(listId: String) = set(LAST_JUST_SAY_IT_LIST, listId)

    /**
     * Whether the in-context notification ask was shown on this phone: once, after the first
     * sign-in, and never again by itself (docs/mobile-app/decisions/0020).
     */
    val notificationAskShown: Flow<Boolean> = read(NOTIFICATION_ASK_SHOWN).map { it == SHOWN }

    suspend fun setNotificationAskShown() = set(NOTIFICATION_ASK_SHOWN, SHOWN)

    /** Whether the member turned push off on this phone in Settings › Notifications. */
    val pushTurnedOff: Flow<Boolean> = read(PUSH).map { it == OFF }

    suspend fun setPushTurnedOff(turnedOff: Boolean) = set(PUSH, OFF.takeIf { turnedOff })

    /**
     * The calendar's view, day and filters as the member left them, as the web keeps them
     * on its device: each as its own text, read by the calendar, which falls back to its defaults for one
     * missing or no longer valid.
     */
    val calendarView: Flow<String?> = read(CALENDAR_VIEW)

    suspend fun setCalendarView(view: String) = set(CALENDAR_VIEW, view)

    /** The calendar's picked day, `YYYY-MM-DD`. */
    val calendarDate: Flow<String?> = read(CALENDAR_DATE)

    suspend fun setCalendarDate(date: String) = set(CALENDAR_DATE, date)

    /**
     * Moves the calendar's picked day in one write: [move] gets the view and the day as kept, the day null while
     * none is, so quick steps each start from the last one's day.
     */
    suspend fun moveCalendarDate(move: (view: String?, date: String?) -> String) {
        dataStore.edit { preferences -> preferences[CALENDAR_DATE] = move(preferences[CALENDAR_VIEW], preferences[CALENDAR_DATE]) }
    }

    /** The members ticked in the calendar's filter, by id; none ticked shows everyone. */
    val calendarMembers: Flow<List<String>> = read(CALENDAR_MEMBERS).map(::memberIdsOf)

    /** Changes the members ticked in one write: [change] gets those kept, so quick ticks each see the last one's. */
    suspend fun changeCalendarMembers(change: (List<String>) -> List<String>) {
        dataStore.edit { preferences ->
            val memberIds = change(memberIdsOf(preferences[CALENDAR_MEMBERS])).joinToString(LIST_SEPARATOR)
            if (memberIds.isEmpty()) preferences.remove(CALENDAR_MEMBERS) else preferences[CALENDAR_MEMBERS] = memberIds
        }
    }

    private fun memberIdsOf(kept: String?): List<String> = kept?.split(LIST_SEPARATOR)?.filter(String::isNotEmpty).orEmpty()

    /** "Only events I take part in". */
    val calendarTakingPart: Flow<Boolean> = read(CALENDAR_TAKING_PART).map { it == ON }

    suspend fun setCalendarTakingPart(takingPart: Boolean) = set(CALENDAR_TAKING_PART, ON.takeIf { takingPart })

    /** The calendar's "Show all": both filters cleared in one write, so no state with only one of them is seen. */
    suspend fun clearCalendarFilters() {
        dataStore.edit { preferences ->
            preferences.remove(CALENDAR_MEMBERS)
            preferences.remove(CALENDAR_TAKING_PART)
        }
    }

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
        val INCLUDE_APP_BETAS = stringPreferencesKey("include_app_betas")
        val SHOPPING_BOUGHT_OPEN = stringPreferencesKey("shopping_bought_open")
        val LAST_JUST_SAY_IT_LIST = stringPreferencesKey("last_just_say_it_list")
        val NOTIFICATION_ASK_SHOWN = stringPreferencesKey("notification_ask_shown")
        val PUSH = stringPreferencesKey("push")
        val CALENDAR_VIEW = stringPreferencesKey("calendar_view")
        val CALENDAR_DATE = stringPreferencesKey("calendar_date")
        val CALENDAR_MEMBERS = stringPreferencesKey("calendar_members")
        val CALENDAR_TAKING_PART = stringPreferencesKey("calendar_taking_part")
        const val LIST_SEPARATOR = ","
        const val ON = "on"
        const val OFF = "off"
        const val OPEN = "open"
        const val SHOWN = "shown"
    }
}
