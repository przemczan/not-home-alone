package com.nothomealone.files.upload

import com.nothomealone.files.url
import com.nothomealone.files.withCoreFoundation
import com.nothomealone.files.withImageSource
import com.nothomealone.files.withOptions
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.reinterpret
import kotlinx.io.files.Path
import kotlinx.io.files.SystemFileSystem
import platform.CoreFoundation.CFRelease
import platform.Foundation.NSNumber
import platform.Foundation.numberWithDouble
import platform.ImageIO.CGImageDestinationAddImageFromSource
import platform.ImageIO.CGImageDestinationCreateWithURL
import platform.ImageIO.CGImageDestinationFinalize
import platform.ImageIO.CGImageSourceGetPrimaryImageIndex
import platform.ImageIO.CGImageSourceRef
import platform.ImageIO.kCGImageDestinationLossyCompressionQuality
import platform.UniformTypeIdentifiers.UTTypeJPEG

/**
 * The picked photo at [photo], turned into a JPEG when it is a HEIC, as an iPhone takes them: the app can't show one
 * while it is being sent. The photo as it is when that fails.
 */
@OptIn(ExperimentalForeignApi::class)
internal fun withoutHeic(photo: Path): Path {
    if (photo.name.substringAfterLast('.', "").lowercase() !in HEIC_EXTENSIONS) return photo
    val jpeg = Path(checkNotNull(photo.parent), "${photo.name.substringBeforeLast('.')}.jpg")
    val written = withImageSource(photo) { writeJpeg(it, jpeg) } ?: false
    SystemFileSystem.delete(if (written) photo else jpeg, mustExist = false)
    return if (written) jpeg else photo
}

/** Writes the photo with what it says of itself, so it stays the right way up. */
@OptIn(ExperimentalForeignApi::class)
private fun writeJpeg(
    photo: CGImageSourceRef,
    jpeg: Path,
): Boolean {
    val destination =
        withCoreFoundation(jpeg.url) { url ->
            withCoreFoundation(UTTypeJPEG.identifier) { type ->
                CGImageDestinationCreateWithURL(url.reinterpret(), type.reinterpret(), 1u, options = null)
            }
        } ?: return false
    try {
        withCoreFoundation(NSNumber.numberWithDouble(JPEG_QUALITY)) { quality ->
            withOptions(kCGImageDestinationLossyCompressionQuality to quality) { options ->
                CGImageDestinationAddImageFromSource(destination, photo, CGImageSourceGetPrimaryImageIndex(photo), options)
            }
        }
        return CGImageDestinationFinalize(destination)
    } finally {
        CFRelease(destination)
    }
}

private val HEIC_EXTENSIONS = setOf("heic", "heif")
private const val JPEG_QUALITY = 0.9
