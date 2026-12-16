package com.nothomealone.language

import android.content.res.Resources
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import java.util.Locale

@Composable
internal actual fun useDefaultLanguage(language: String?) {
    // Read so a configuration change, after which Android resets the default locale, sets it again.
    LocalConfiguration.current
    val locale = language?.let(Locale::forLanguageTag) ?: Resources.getSystem().configuration.locales[0]
    if (Locale.getDefault() != locale) Locale.setDefault(locale)
}
