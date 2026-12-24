package com.nothomealone.language

import platform.Foundation.NSBundle
import platform.Foundation.NSUserDefaults

/**
 * iOS's own language setting for the app, which the phone's Settings show and change (docs/mobile-app/decisions/0019).
 *
 * iOS keeps it as `AppleLanguages` in the app's defaults, the same key the app must write to show any language,
 * the profile's too ([show]). So the app also keeps which language it wrote last: another one found at start
 * is the member's choice in Settings, as iOS ends the app when they change it. It must be made before the
 * first screen, whose language [show] writes over what Settings left.
 */
internal class IosSystemAppLocales(
    private val defaults: NSUserDefaults = NSUserDefaults.standardUserDefaults,
    private val domain: String = checkNotNull(NSBundle.mainBundle.bundleIdentifier),
) : SystemAppLocales {
    override val supported = true

    init {
        val kept = keptLanguage()
        if (kept != defaults.stringForKey(SHOWN)) setLanguage(kept)
    }

    override fun language(): String? = defaults.stringForKey(CHOSEN)

    override fun setLanguage(language: String?) = defaults.setOrRemove(language, CHOSEN)

    /** Has the app's texts read in [language], or in the phone's when null. */
    fun show(language: String?) {
        if (language == keptLanguage() && language == defaults.stringForKey(SHOWN)) return
        defaults.setOrRemove(language?.let(::listOf), APPLE_LANGUAGES)
        defaults.setOrRemove(language, SHOWN)
    }

    // The app's own value only: a plain read falls back to the phone's languages.
    private fun keptLanguage(): String? {
        val languages = defaults.persistentDomainForName(domain)?.get(APPLE_LANGUAGES) as? List<*>
        return (languages?.firstOrNull() as? String)?.substringBefore('-')
    }

    private fun NSUserDefaults.setOrRemove(
        value: Any?,
        key: String,
    ) = if (value == null) removeObjectForKey(key) else setObject(value, key)

    private companion object {
        const val APPLE_LANGUAGES = "AppleLanguages"
        const val CHOSEN = "app_language_chosen"
        const val SHOWN = "app_language_shown"
    }
}
