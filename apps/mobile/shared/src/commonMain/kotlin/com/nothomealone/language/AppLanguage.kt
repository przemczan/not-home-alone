package com.nothomealone.language

import com.nothomealone.platform.DevicePreferences
import kotlinx.coroutines.flow.Flow

/** The languages the app is translated into, as ISO 639-1 codes: the only ones Settings lists. */
val appLanguages: List<String> = listOf("en", "pl")

/**
 * The language the app shows (docs/mobile-app/decisions/0019): the one chosen on this phone, else the
 * profile's, else the instance's default. Each is skipped when the app isn't translated into it; null when
 * none is known, so the system's language stands.
 */
fun resolveAppLanguage(
    phoneLanguage: String?,
    memberLanguage: String?,
    instanceLanguage: String?,
): String? = listOf(phoneLanguage, memberLanguage, instanceLanguage).firstOrNull { it in appLanguages }

/**
 * Android's per-app language, which the system's app-language screen shows and changes too. Android 13
 * and later have it in `LocaleManager`; below, [supported] is false and the app keeps the choice alone.
 */
interface SystemAppLocales {
    val supported: Boolean

    /** The per-app language as an ISO 639-1 code; null when none is set. */
    fun language(): String?

    fun setLanguage(language: String?)
}

/**
 * The phone's language choice, for Settings (design 5.5): [followProfile] or [use] one of [appLanguages].
 * The choice is kept in [DevicePreferences], so it survives signing out, and given to Android's per-app
 * language where there is one.
 *
 * Below Android 13 the choice lives in [DevicePreferences] only: `AppCompatDelegate` would need appcompat
 * and an AppCompatActivity for an effect the app already gets by resolving the language itself.
 */
class AppLanguage(
    private val devicePreferences: DevicePreferences,
    private val systemAppLocales: SystemAppLocales,
) {
    /** The language chosen on this phone; null follows the profile. */
    val phoneLanguage: Flow<String?> get() = devicePreferences.languageOverride

    suspend fun followProfile() {
        devicePreferences.setLanguageOverride(null)
        systemAppLocales.setLanguage(null)
    }

    suspend fun use(language: String) {
        require(language in appLanguages) { "The app isn't translated into $language" }
        devicePreferences.setLanguageOverride(language)
        systemAppLocales.setLanguage(language)
    }

    /** Takes a choice made on the system's app-language screen, which the app sees on returning to the foreground. */
    suspend fun syncFromSystem() {
        if (!systemAppLocales.supported) return
        devicePreferences.setLanguageOverride(systemAppLocales.language()?.takeIf { it in appLanguages })
    }
}
