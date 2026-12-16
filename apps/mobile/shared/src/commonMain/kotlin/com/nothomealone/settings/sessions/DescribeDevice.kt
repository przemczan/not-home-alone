package com.nothomealone.settings.sessions

/** A device as a member recognises it: its browser and its system, each when the user agent says. */
data class DeviceDescription(
    val browser: String?,
    val system: String?,
)

/** The phone an app session signed in on, as the app's user agent says: its system release and model. */
data class AppDeviceDescription(
    val system: String?,
    val device: String?,
)

private class Pattern(
    val name: String,
    val test: Regex,
)

// As the web's describe-device.ts. Order matters: most browsers also say "Chrome" or "Safari", so the ones
// built on them come first.
private val browsers =
    listOf(
        Pattern("Edge", Regex("""\bEdg(?:e|A|iOS)?/""")),
        Pattern("Opera", Regex("""\b(?:OPR|Opera|OPT)/""")),
        Pattern("Samsung Internet", Regex("""\bSamsungBrowser/""")),
        Pattern("Vivaldi", Regex("""\bVivaldi/""")),
        Pattern("Firefox", Regex("""\b(?:Firefox|FxiOS)/""")),
        Pattern("Chrome", Regex("""\b(?:Chrome|CriOS)/""")),
        Pattern("Safari", Regex("""\bVersion/[\d.]+.*\bSafari/""")),
    )

// iPads ask for desktop pages, so an iPad that says "Macintosh" reads as macOS.
private val systems =
    listOf(
        Pattern("iPadOS", Regex("""\biPad\b""")),
        Pattern("iOS", Regex("""\b(?:iPhone|iPod)\b""")),
        Pattern("Android", Regex("""\bAndroid\b""")),
        Pattern("ChromeOS", Regex("""\bCrOS\b""")),
        Pattern("Windows", Regex("""\bWindows\b""")),
        Pattern("macOS", Regex("""\bMac OS X\b|\bMacintosh\b""")),
        Pattern("Linux", Regex("""\bLinux\b""")),
    )

/** Systems that run on phones and tablets, shown with a phone rather than a screen. */
internal val handheldSystems = setOf("iOS", "iPadOS", "Android")

// The app's own, as AppInfo.userAgent sends it: `NotHomeAlone/0.1.0 (Android 16; Google Pixel 9)`. Early
// builds sent the system alone.
private val appUserAgent = Regex("""^NotHomeAlone/\S+ \(([^;()]*)(?:;([^()]*))?\)""")

private fun firstMatch(
    patterns: List<Pattern>,
    userAgent: String,
): String? = patterns.firstOrNull { it.test.containsMatchIn(userAgent) }?.name

/**
 * The browser and system a user agent names, such as Firefox and Windows. A small reading of the common
 * ones, enough to tell a member's devices apart; anything else is left null.
 */
fun describeDevice(userAgent: String?): DeviceDescription {
    if (userAgent == null) return DeviceDescription(browser = null, system = null)
    return DeviceDescription(browser = firstMatch(browsers, userAgent), system = firstMatch(systems, userAgent))
}

/** The system release and the phone's model the app's user agent names; null for each it doesn't. */
fun describeAppDevice(userAgent: String?): AppDeviceDescription {
    val match = userAgent?.let { appUserAgent.find(it) } ?: return AppDeviceDescription(system = null, device = null)
    return AppDeviceDescription(
        system = match.groupValues[1].trim().ifEmpty { null },
        device = match.groupValues[2].trim().ifEmpty { null },
    )
}
