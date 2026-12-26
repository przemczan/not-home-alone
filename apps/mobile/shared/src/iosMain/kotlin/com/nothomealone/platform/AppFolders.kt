package com.nothomealone.platform

import kotlinx.cinterop.ExperimentalForeignApi
import platform.Foundation.NSApplicationSupportDirectory
import platform.Foundation.NSCachesDirectory
import platform.Foundation.NSFileManager
import platform.Foundation.NSNumber
import platform.Foundation.NSURL
import platform.Foundation.NSURLIsExcludedFromBackupKey
import platform.Foundation.NSUserDomainMask
import platform.Foundation.numberWithBool

/**
 * The folder for the database and the settings, made when it is missing. It stays out of the phone's backups,
 * as on Android, where the app allows none.
 */
@OptIn(ExperimentalForeignApi::class)
internal val appDataFolder: String by lazy {
    val files = NSFileManager.defaultManager
    val support = systemFolder(NSApplicationSupportDirectory)
    val folder = checkNotNull(support.URLByAppendingPathComponent("NotHomeAlone", isDirectory = true))
    check(files.createDirectoryAtURL(folder, withIntermediateDirectories = true, attributes = null, error = null)) {
        "The app's data folder can't be made"
    }
    folder.setResourceValue(NSNumber.numberWithBool(true), forKey = NSURLIsExcludedFromBackupKey, error = null)
    checkNotNull(folder.path)
}

/** The app's cache, which the phone's backups leave out and iOS may empty while the app isn't running. */
internal val appCacheFolder: String by lazy { checkNotNull(systemFolder(NSCachesDirectory).path) }

private fun systemFolder(folder: ULong): NSURL = NSFileManager.defaultManager.URLsForDirectory(folder, NSUserDomainMask).first() as NSURL
