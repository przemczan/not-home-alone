package com.nothomealone.platform

import android.content.Context
import android.os.Build

actual fun currentSystem(): SystemDescription =
    SystemDescription(
        release = "Android ${Build.VERSION.RELEASE}",
        device = "${Build.MANUFACTURER} ${Build.MODEL}",
    )

/** The app's [AppInfo]; the version and the flavor come from the app module's BuildConfig. */
fun androidAppInfo(
    context: Context,
    versionName: String,
    buildFlavor: String,
): AppInfo =
    AppInfo(
        versionName = versionName,
        buildFlavor = buildFlavor,
        installerPackage = installerPackage(context),
        system = currentSystem(),
    )

private fun installerPackage(context: Context): String? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName
    } else {
        @Suppress("DEPRECATION")
        context.packageManager.getInstallerPackageName(context.packageName)
    }
