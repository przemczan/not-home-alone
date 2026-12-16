package com.nothomealone.chat.upload

import kotlin.math.roundToLong

private const val KIB = 1024L
private const val MIB = KIB * 1024
private const val GIB = MIB * 1024
private const val TENTHS = 10.0

/**
 * A number of bytes to read, as the web's `formatBytesToRead` writes it: in B under 1 KB, in KB under
 * 1 MB, in MB under 1 GB and in GB from there, to one decimal, with Polish's decimal comma.
 */
fun formatBytes(
    bytes: Long,
    language: String,
): String {
    val (unitBytes, unit) =
        when {
            bytes >= GIB -> GIB to "GB"
            bytes >= MIB -> MIB to "MB"
            bytes >= KIB -> KIB to "KB"
            else -> 1L to "B"
        }
    val tenths = (bytes * TENTHS / unitBytes).roundToLong()
    val whole = tenths / TENTHS.toLong()
    val fraction = tenths % TENTHS.toLong()
    val separator = if (language == "pl") "," else "."
    val number = if (fraction == 0L) "$whole" else "$whole$separator$fraction"
    return "$number $unit"
}
