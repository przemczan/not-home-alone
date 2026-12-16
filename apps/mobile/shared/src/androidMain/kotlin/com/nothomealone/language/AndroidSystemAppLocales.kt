package com.nothomealone.language

import android.app.LocaleManager
import android.content.Context
import android.os.Build
import android.os.LocaleList

/** Android's per-app language in `LocaleManager`, on Android 13 and later only (docs/mobile-app/decisions/0019). */
class AndroidSystemAppLocales(
    private val context: Context,
) : SystemAppLocales {
    override val supported: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    override fun language(): String? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return null
        val locales = context.getSystemService(LocaleManager::class.java).applicationLocales
        return if (locales.isEmpty) null else locales[0].language
    }

    override fun setLanguage(language: String?) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        context.getSystemService(LocaleManager::class.java).applicationLocales =
            language?.let(LocaleList::forLanguageTags) ?: LocaleList.getEmptyLocaleList()
    }
}
