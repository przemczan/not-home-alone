package com.nothomealone.location.setup

/**
 * A phone maker whose own settings stop apps in the background on top of Android's (design 6.4), with the
 * [checklist] of what the member changes there, in order. Oppo, realme and OnePlus share ColorOS's screens.
 */
enum class PhoneMaker(
    /** The maker's name as the member reads it on the phone. */
    val displayName: String,
    val checklist: List<MakerSetting>,
) {
    Xiaomi("Xiaomi", listOf(MakerSetting.Autostart, MakerSetting.XiaomiBatterySaver, MakerSetting.LockInRecentApps)),
    Samsung("Samsung", listOf(MakerSetting.SamsungNeverSleepingApps, MakerSetting.SamsungAppBattery)),
    Huawei("Huawei", listOf(MakerSetting.HuaweiAppLaunch, MakerSetting.LockInRecentApps)),
    OnePlus("OnePlus", listOf(MakerSetting.Autostart, MakerSetting.ColorOsBackgroundActivity, MakerSetting.LockInRecentApps)),
    Oppo("Oppo", listOf(MakerSetting.Autostart, MakerSetting.ColorOsBackgroundActivity, MakerSetting.LockInRecentApps)),
    Realme("realme", listOf(MakerSetting.Autostart, MakerSetting.ColorOsBackgroundActivity, MakerSetting.LockInRecentApps)),
    Vivo("Vivo", listOf(MakerSetting.Autostart, MakerSetting.VivoHighBackgroundPower, MakerSetting.LockInRecentApps)),
    ;

    companion object {
        /** The maker of a phone by Android's `Build.MANUFACTURER`, whatever its case; null for any other. */
        fun of(manufacturer: String): PhoneMaker? = entries.firstOrNull { it.name.equals(manufacturer.trim(), ignoreCase = true) }
    }
}

/** One setting of a maker's checklist; [opens] when the app has a button to its screen, else it is told in words. */
enum class MakerSetting(
    val opens: Boolean,
) {
    /** Xiaomi's, OnePlus's, Oppo's, realme's and Vivo's Autostart (or Auto-launch) list. */
    Autostart(opens = true),

    /** Xiaomi's per-app Battery saver: "No restrictions". */
    XiaomiBatterySaver(opens = true),

    /** Huawei's App launch: managed by hand, with every switch on. */
    HuaweiAppLaunch(opens = true),

    /** Samsung's "Never sleeping apps" in Device care's battery. */
    SamsungNeverSleepingApps(opens = true),

    /** Samsung's per-app battery: "Unrestricted", on the app's page. */
    SamsungAppBattery(opens = true),

    /** ColorOS's per-app battery: background activity allowed, on the app's page. */
    ColorOsBackgroundActivity(opens = true),

    /** Vivo's per-app battery: high background power use allowed, on the app's page. */
    VivoHighBackgroundPower(opens = true),

    /** The lock on the app's card in recent apps, which no screen can open. */
    LockInRecentApps(opens = false),
}
