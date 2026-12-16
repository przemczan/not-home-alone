package com.nothomealone.language

import androidx.compose.runtime.Composable
import java.util.Locale

/** The JVM's locale when the app first changed it. */
private val systemLocale: Locale = Locale.getDefault()

@Composable
internal actual fun useDefaultLanguage(language: String?) {
    val locale = language?.let(Locale::forLanguageTag) ?: systemLocale
    if (Locale.getDefault() != locale) Locale.setDefault(locale)
}
