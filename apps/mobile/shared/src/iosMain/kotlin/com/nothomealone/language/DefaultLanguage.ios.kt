package com.nothomealone.language

import androidx.compose.runtime.Composable
import platform.Foundation.NSUserDefaults

private const val APPLE_LANGUAGES = "AppleLanguages"

// Compose resources read NSLocale.preferredLanguages, which this key of the app's own defaults overrides.
@Composable
internal actual fun useDefaultLanguage(language: String?) {
    val defaults = NSUserDefaults.standardUserDefaults
    if (language == null) {
        defaults.removeObjectForKey(APPLE_LANGUAGES)
    } else if (defaults.stringArrayForKey(APPLE_LANGUAGES) != listOf(language)) {
        defaults.setObject(listOf(language), forKey = APPLE_LANGUAGES)
    }
}
