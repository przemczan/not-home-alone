package com.nothomealone.platform

import platform.Foundation.NSBundle
import platform.UIKit.UIDevice

actual fun currentSystem(): SystemDescription =
    with(UIDevice.currentDevice) {
        SystemDescription(release = "$systemName $systemVersion", device = "Apple $model")
    }

/** The app's [AppInfo]; the version and the ID come from iosApp's bundle, the links from apps/mobile/gradle.properties. */
internal fun iosAppInfo(): AppInfo =
    AppInfo(
        versionName = NSBundle.mainBundle.objectForInfoDictionaryKey("CFBundleShortVersionString") as String,
        applicationId = checkNotNull(NSBundle.mainBundle.bundleIdentifier) { "The app's bundle has no identifier" },
        buildFlavor = IOS_BUILD_FLAVOR,
        installerPackage = null,
        system = currentSystem(),
        appSignInRedirectUri = APP_SIGN_IN_REDIRECT_URI,
        appDownloadPage = APP_DOWNLOAD_PAGE,
        releaseRepository = RELEASE_REPOSITORY,
    )
