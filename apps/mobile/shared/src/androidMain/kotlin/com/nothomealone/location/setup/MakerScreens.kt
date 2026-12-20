package com.nothomealone.location.setup

import android.content.ComponentName
import android.content.Context
import android.content.Intent

/**
 * The maker's own screens for [setting] on a phone by [maker], the likeliest first (dontkillmyapp.com): their
 * names change between versions of the maker's Android, so each is tried until one starts. None for a setting
 * on the app's own page in Android's settings, which the caller opens instead.
 */
internal fun makerScreens(
    context: Context,
    maker: PhoneMaker?,
    setting: MakerSetting,
): List<Intent> =
    when (setting) {
        MakerSetting.Autostart -> autostartScreens(maker)

        MakerSetting.XiaomiBatterySaver -> listOf(xiaomiBatterySaver(context))

        MakerSetting.HuaweiAppLaunch -> huaweiAppLaunch

        MakerSetting.SamsungNeverSleepingApps -> samsungBattery

        MakerSetting.SamsungAppBattery,
        MakerSetting.ColorOsBackgroundActivity,
        MakerSetting.VivoHighBackgroundPower,
        MakerSetting.LockInRecentApps,
        -> emptyList()
    }

private fun autostartScreens(maker: PhoneMaker?): List<Intent> =
    when (maker) {
        PhoneMaker.Xiaomi -> {
            screens("com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity")
        }

        PhoneMaker.OnePlus -> {
            screens("com.oneplus.security" to "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity") +
                colorOsStartup
        }

        PhoneMaker.Oppo, PhoneMaker.Realme -> {
            colorOsStartup
        }

        PhoneMaker.Vivo -> {
            screens(
                "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
                "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
            )
        }

        PhoneMaker.Samsung, PhoneMaker.Huawei, null -> {
            emptyList()
        }
    }

/** ColorOS's startup list, on Oppo, realme and the newer OnePlus phones. */
private val colorOsStartup: List<Intent>
    get() =
        screens(
            "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
            "com.oppo.safe" to "com.oppo.safe.permission.startup.StartupAppListActivity",
        )

private val huaweiAppLaunch: List<Intent>
    get() =
        screens(
            "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.huawei.systemmanager" to "com.huawei.systemmanager.optimize.process.ProtectActivity",
        )

private val samsungBattery: List<Intent>
    get() =
        screens(
            "com.samsung.android.lool" to "com.samsung.android.sm.battery.ui.BatteryActivity",
            "com.samsung.android.sm" to "com.samsung.android.sm.battery.ui.BatteryActivity",
        )

/** MIUI's battery saver for one app, which it opens on the app named in the extras. */
private fun xiaomiBatterySaver(context: Context): Intent =
    Intent()
        .setComponent(ComponentName("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"))
        .putExtra("package_name", context.packageName)
        .putExtra("package_label", context.applicationInfo.loadLabel(context.packageManager).toString())

private fun screens(vararg components: Pair<String, String>): List<Intent> =
    components.map { (pkg, activity) -> Intent().setComponent(ComponentName(pkg, activity)) }
