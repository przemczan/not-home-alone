package com.nothomealone.files

import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.io.files.Path
import kotlinx.io.files.SystemFileSystem
import platform.Foundation.NSFileManager
import platform.Foundation.NSURL
import kotlin.uuid.Uuid

/** The path of a file named [name] in a new folder of its own in [folder], so files of one name never meet. */
internal fun newFileIn(
    folder: Path,
    name: String,
): Path {
    val own = Path(folder, Uuid.random().toString())
    SystemFileSystem.createDirectories(own)
    return Path(own, name)
}

/** Deletes the file or the folder with all it holds; one already gone is no error. */
@OptIn(ExperimentalForeignApi::class)
internal fun deleteAll(path: Path) {
    NSFileManager.defaultManager.removeItemAtPath(path.toString(), error = null)
}

internal val Path.url: NSURL get() = NSURL.fileURLWithPath(toString())
