package com.nothomealone.files

import kotlinx.cinterop.BetaInteropApi
import kotlinx.cinterop.COpaquePointer
import kotlinx.cinterop.CPointed
import kotlinx.cinterop.CPointer
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.autoreleasepool
import kotlinx.cinterop.ptr
import kotlinx.cinterop.reinterpret
import kotlinx.io.files.Path
import platform.CoreFoundation.CFDictionaryAddValue
import platform.CoreFoundation.CFDictionaryCreateMutable
import platform.CoreFoundation.CFDictionaryRef
import platform.CoreFoundation.CFRelease
import platform.CoreFoundation.CFStringRef
import platform.CoreFoundation.kCFTypeDictionaryKeyCallBacks
import platform.CoreFoundation.kCFTypeDictionaryValueCallBacks
import platform.Foundation.CFBridgingRetain
import platform.ImageIO.CGImageSourceCreateWithURL
import platform.ImageIO.CGImageSourceRef

// ImageIO speaks Core Foundation, whose objects Kotlin doesn't free: each helper frees what it made.

/** What [read] makes of the image file at [image]; null when there is no such file. */
@OptIn(ExperimentalForeignApi::class, BetaInteropApi::class)
internal fun <T> withImageSource(
    image: Path,
    read: (CGImageSourceRef) -> T,
): T? =
    autoreleasepool {
        val source = withCoreFoundation(image.url) { CGImageSourceCreateWithURL(it.reinterpret(), options = null) }
        source?.let {
            try {
                read(it)
            } finally {
                CFRelease(it)
            }
        }
    }

/** Gives [use] a Foundation object, such as a string, a number or an address, as its Core Foundation counterpart. */
@OptIn(ExperimentalForeignApi::class)
internal fun <T> withCoreFoundation(
    value: Any,
    use: (CPointer<out CPointed>) -> T,
): T {
    val reference = checkNotNull(CFBridgingRetain(value))
    try {
        return use(reference)
    } finally {
        CFRelease(reference)
    }
}

/** Gives [use] a dictionary of [entries], as ImageIO takes its options. */
@OptIn(ExperimentalForeignApi::class)
internal fun <T> withOptions(
    vararg entries: Pair<CFStringRef?, COpaquePointer?>,
    use: (CFDictionaryRef?) -> T,
): T {
    val options =
        CFDictionaryCreateMutable(null, entries.size.toLong(), kCFTypeDictionaryKeyCallBacks.ptr, kCFTypeDictionaryValueCallBacks.ptr)
    try {
        entries.forEach { (key, value) -> CFDictionaryAddValue(options, key, value) }
        return use(options)
    } finally {
        CFRelease(options)
    }
}
