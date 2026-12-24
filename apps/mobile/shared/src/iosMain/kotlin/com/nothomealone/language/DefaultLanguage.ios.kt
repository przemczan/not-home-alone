package com.nothomealone.language

import androidx.compose.runtime.Composable
import org.koin.compose.koinInject

// Compose resources read NSLocale.preferredLanguages, which the app's own language setting overrides.
@Composable
internal actual fun useDefaultLanguage(language: String?) = koinInject<IosSystemAppLocales>().show(language)
