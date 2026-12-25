package com.nothomealone.profile.image

import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.toComposeImageBitmap
import com.nothomealone.files.upload.PickedCopies
import com.nothomealone.files.withCoreFoundation
import com.nothomealone.files.withImageSource
import com.nothomealone.files.withOptions
import com.nothomealone.profile.image.PhotoProcessor.Companion.AVATAR_SIDE
import com.nothomealone.profile.image.PhotoProcessor.Companion.JPEG_QUALITY
import com.nothomealone.profile.image.PhotoProcessor.Companion.PREVIEW_MAX_SIDE
import com.nothomealone.ui.components.CropRect
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.IntVar
import kotlinx.cinterop.alloc
import kotlinx.cinterop.memScoped
import kotlinx.cinterop.ptr
import kotlinx.cinterop.readBytes
import kotlinx.cinterop.reinterpret
import kotlinx.cinterop.value
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.IO
import kotlinx.coroutines.withContext
import kotlinx.io.files.Path
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorSpace
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.Image
import org.jetbrains.skia.ImageInfo
import platform.CoreFoundation.CFDictionaryGetValue
import platform.CoreFoundation.CFDictionaryRef
import platform.CoreFoundation.CFNumberGetValue
import platform.CoreFoundation.CFRelease
import platform.CoreFoundation.CFStringRef
import platform.CoreFoundation.kCFBooleanTrue
import platform.CoreFoundation.kCFNumberIntType
import platform.CoreGraphics.CGBitmapContextCreate
import platform.CoreGraphics.CGBitmapContextCreateImage
import platform.CoreGraphics.CGBitmapContextGetBytesPerRow
import platform.CoreGraphics.CGBitmapContextGetData
import platform.CoreGraphics.CGColorSpaceCreateWithName
import platform.CoreGraphics.CGColorSpaceRelease
import platform.CoreGraphics.CGContextDrawImage
import platform.CoreGraphics.CGContextRef
import platform.CoreGraphics.CGContextRelease
import platform.CoreGraphics.CGContextRotateCTM
import platform.CoreGraphics.CGContextSetInterpolationQuality
import platform.CoreGraphics.CGContextTranslateCTM
import platform.CoreGraphics.CGImageAlphaInfo
import platform.CoreGraphics.CGImageGetHeight
import platform.CoreGraphics.CGImageGetWidth
import platform.CoreGraphics.CGImageRef
import platform.CoreGraphics.CGImageRelease
import platform.CoreGraphics.CGRectMake
import platform.CoreGraphics.kCGColorSpaceSRGB
import platform.CoreGraphics.kCGInterpolationHigh
import platform.Foundation.NSNumber
import platform.Foundation.numberWithInt
import platform.ImageIO.CGImageSourceCopyPropertiesAtIndex
import platform.ImageIO.CGImageSourceCreateThumbnailAtIndex
import platform.ImageIO.CGImageSourceGetPrimaryImageIndex
import platform.ImageIO.CGImageSourceRef
import platform.ImageIO.kCGImagePropertyOrientation
import platform.ImageIO.kCGImagePropertyOrientationLeft
import platform.ImageIO.kCGImagePropertyOrientationLeftMirrored
import platform.ImageIO.kCGImagePropertyPixelHeight
import platform.ImageIO.kCGImagePropertyPixelWidth
import platform.ImageIO.kCGImageSourceCreateThumbnailFromImageAlways
import platform.ImageIO.kCGImageSourceCreateThumbnailWithTransform
import platform.ImageIO.kCGImageSourceThumbnailMaxPixelSize
import platform.UIKit.UIImage
import platform.UIKit.UIImageJPEGRepresentation
import kotlin.math.PI
import kotlin.math.ceil

/**
 * The [PhotoProcessor] on iOS. ImageIO decodes a photo no larger than asked for and turns it upright, so a 48-megapixel
 * one never sits whole in memory for a preview. The avatar is drawn anew, so none of the photo's metadata goes with it.
 */
@OptIn(ExperimentalForeignApi::class)
internal class IosPhotoProcessor : PhotoProcessor {
    override suspend fun load(photo: PickedPhoto): LoadedPhoto =
        reading(photo) { source ->
            val (width, height) = uprightSize(source)
            LoadedPhoto(photo, withUpright(source, PREVIEW_MAX_SIDE, ::composeBitmap), width, height)
        }

    override suspend fun cropToAvatar(
        photo: PickedPhoto,
        crop: CropRect,
        quarterTurns: Int,
    ): ByteArray =
        reading(photo) { source ->
            val (width, height) = uprightSize(source)
            val scale = AVATAR_SIDE.toDouble() / crop.size
            // The smallest that still leaves the square at least AVATAR_SIDE pixels wide.
            val maxSide = ceil(maxOf(width, height) * minOf(1.0, scale)).toInt()
            withUpright(source, maxSide) { upright ->
                drawn(AVATAR_SIDE, AVATAR_SIDE) { context ->
                    val drawnWidth = width * scale
                    val drawnHeight = height * scale
                    val sidesSwapped = quarterTurns % 2 != 0
                    val turnedWidth = if (sidesSwapped) drawnHeight else drawnWidth
                    val turnedHeight = if (sidesSwapped) drawnWidth else drawnHeight
                    // Core Graphics counts up from the bottom, and turns left for positive angles, as the crop's turns do.
                    CGContextTranslateCTM(
                        context,
                        turnedWidth / 2 - crop.left * scale,
                        AVATAR_SIDE + crop.top * scale - turnedHeight / 2,
                    )
                    CGContextRotateCTM(context, quarterTurns * PI / 2)
                    CGContextDrawImage(context, CGRectMake(-drawnWidth / 2, -drawnHeight / 2, drawnWidth, drawnHeight), upright)
                    jpegOf(context)
                }
            }
        }

    override fun discard(photo: PickedPhoto) = PickedCopies.delete(Path(photo.location))

    private suspend fun <T : Any> reading(
        photo: PickedPhoto,
        read: (CGImageSourceRef) -> T,
    ): T = withContext(Dispatchers.IO) { withImageSource(Path(photo.location), read) ?: throw PhotoUnreadableException() }

    /** The full photo's width and height once upright. */
    private fun uprightSize(source: CGImageSourceRef): Pair<Int, Int> {
        val properties =
            CGImageSourceCopyPropertiesAtIndex(source, CGImageSourceGetPrimaryImageIndex(source), options = null)
                ?: throw PhotoUnreadableException()
        try {
            val width = numberIn(properties, kCGImagePropertyPixelWidth)
            val height = numberIn(properties, kCGImagePropertyPixelHeight)
            if (width == null || height == null || width <= 0 || height <= 0) throw PhotoUnreadableException()
            val onItsSide = numberIn(properties, kCGImagePropertyOrientation) in ON_ITS_SIDE
            return if (onItsSide) height to width else width to height
        } finally {
            CFRelease(properties)
        }
    }

    private fun numberIn(
        properties: CFDictionaryRef,
        key: CFStringRef?,
    ): Int? =
        memScoped {
            val number = alloc<IntVar>()
            val value = CFDictionaryGetValue(properties, key) ?: return null
            if (CFNumberGetValue(value.reinterpret(), kCFNumberIntType, number.ptr)) number.value else null
        }

    /** Gives [use] the photo upright, its longer side at most [maxSide] pixels. */
    private fun <T> withUpright(
        source: CGImageSourceRef,
        maxSide: Int,
        use: (CGImageRef) -> T,
    ): T {
        val upright =
            withCoreFoundation(NSNumber.numberWithInt(maxSide)) { side ->
                withOptions(
                    kCGImageSourceCreateThumbnailFromImageAlways to kCFBooleanTrue,
                    kCGImageSourceCreateThumbnailWithTransform to kCFBooleanTrue,
                    kCGImageSourceThumbnailMaxPixelSize to side,
                ) { CGImageSourceCreateThumbnailAtIndex(source, CGImageSourceGetPrimaryImageIndex(source), it) }
            } ?: throw PhotoUnreadableException()
        try {
            return use(upright)
        } finally {
            CGImageRelease(upright)
        }
    }

    private fun composeBitmap(image: CGImageRef): ImageBitmap {
        val width = CGImageGetWidth(image).toInt()
        val height = CGImageGetHeight(image).toInt()
        return drawn(width, height) { context ->
            CGContextDrawImage(context, CGRectMake(0.0, 0.0, width.toDouble(), height.toDouble()), image)
            val rowBytes = CGBitmapContextGetBytesPerRow(context).toInt()
            val pixels = checkNotNull(CGBitmapContextGetData(context)).readBytes(rowBytes * height)
            val info = ImageInfo(width, height, ColorType.RGBA_8888, ColorAlphaType.PREMUL, ColorSpace.sRGB)
            Image.makeRaster(info, pixels, rowBytes).toComposeImageBitmap()
        }
    }

    /** Gives [draw] an empty picture of [width] by [height] pixels to draw on, four bytes each: red, green, blue, alpha. */
    private fun <T> drawn(
        width: Int,
        height: Int,
        draw: (CGContextRef) -> T,
    ): T {
        val colors = CGColorSpaceCreateWithName(kCGColorSpaceSRGB)
        val context =
            CGBitmapContextCreate(
                data = null,
                width = width.toULong(),
                height = height.toULong(),
                bitsPerComponent = 8u,
                // Zero has it worked out.
                bytesPerRow = 0u,
                space = colors,
                bitmapInfo = CGImageAlphaInfo.kCGImageAlphaPremultipliedLast.value,
            )
        CGColorSpaceRelease(colors)
        if (context == null) throw PhotoUnreadableException()
        try {
            CGContextSetInterpolationQuality(context, kCGInterpolationHigh)
            return draw(context)
        } finally {
            CGContextRelease(context)
        }
    }

    private fun jpegOf(context: CGContextRef): ByteArray {
        val image = CGBitmapContextCreateImage(context) ?: throw PhotoUnreadableException()
        try {
            val jpeg = UIImageJPEGRepresentation(UIImage.imageWithCGImage(image), JPEG_QUALITY / 100.0)
            return jpeg?.bytes?.readBytes(jpeg.length.toInt()) ?: throw PhotoUnreadableException()
        } finally {
            CGImageRelease(image)
        }
    }

    private companion object {
        /** The four orientations of a photo stored a quarter turn off, mirrored or not. */
        val ON_ITS_SIDE = kCGImagePropertyOrientationLeftMirrored.toInt()..kCGImagePropertyOrientationLeft.toInt()
    }
}
