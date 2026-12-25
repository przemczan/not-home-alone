package com.nothomealone.files.upload

import com.nothomealone.files.deleteAll
import com.nothomealone.files.newFileIn
import com.nothomealone.files.sharedName
import com.nothomealone.files.url
import com.nothomealone.platform.appCacheFolder
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.io.files.Path
import platform.Foundation.NSFileManager
import platform.Foundation.NSURL

/**
 * The app's own copies of what the member picked or took, each in a folder of its own under its own name. The
 * system's pickers give a file only until their answer is handled, so it is copied here at once; the upload or the
 * profile photo made from it deletes it.
 */
internal object PickedCopies {
    private val folder: Path get() = Path(appCacheFolder, "picked")

    /** Where a copy named [name] goes. */
    fun newFile(name: String): Path = newFileIn(folder, sharedName(name, contentType = null))

    /** Moves the file at [source], which is the app's to take, in under [name]. Null when it can't be read. */
    @OptIn(ExperimentalForeignApi::class)
    fun take(
        source: NSURL,
        name: String,
    ): Path? {
        val copy = newFile(name)
        val files = NSFileManager.defaultManager
        // A file the system still owns can be read but not moved.
        val taken =
            files.moveItemAtURL(source, toURL = copy.url, error = null) ||
                files.copyItemAtURL(source, toURL = copy.url, error = null)
        if (!taken) delete(copy)
        return copy.takeIf { taken }
    }

    /** Deletes the copy at [path] with its folder; a file that is no copy here stays. */
    fun delete(path: Path) {
        val own = path.parent ?: return
        if (own.parent == folder) deleteAll(own)
    }

    fun deleteAll() = deleteAll(folder)
}
