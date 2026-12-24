package com.nothomealone.appupdate

/**
 * An app version as releases name it, `<major>.<minor>.<patch>` with an optional `-<pre-release>`, ordered
 * as semver orders them: a pre-release comes before its release, and its dot-separated parts compare as
 * numbers when both are numbers, else as text.
 */
data class AppVersion(
    val major: Int,
    val minor: Int,
    val patch: Int,
    val preRelease: String? = null,
) : Comparable<AppVersion> {
    val isBeta: Boolean get() = preRelease != null

    override fun compareTo(other: AppVersion): Int =
        compareValuesBy(this, other, AppVersion::major, AppVersion::minor, AppVersion::patch).takeIf { it != 0 }
            ?: comparePreReleases(preRelease, other.preRelease)

    override fun toString(): String = "$major.$minor.$patch" + (preRelease?.let { "-$it" } ?: "")

    companion object {
        private val pattern = Regex("""(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?""")

        /** [text] as a version, or null when it isn't one; build metadata (`+…`) is left out, as semver ignores it. */
        fun parse(text: String): AppVersion? {
            val match = pattern.matchEntire(text.substringBefore('+')) ?: return null
            val (major, minor, patch, preRelease) = match.destructured
            return AppVersion(
                major = major.toIntOrNull() ?: return null,
                minor = minor.toIntOrNull() ?: return null,
                patch = patch.toIntOrNull() ?: return null,
                preRelease = preRelease.ifEmpty { null },
            )
        }
    }
}

private fun comparePreReleases(
    first: String?,
    second: String?,
): Int {
    if (first == second) return 0
    if (first == null) return 1
    if (second == null) return -1
    val firstParts = first.split('.')
    val secondParts = second.split('.')
    firstParts.zip(secondParts).forEach { (a, b) ->
        val order = comparePreReleasePart(a, b)
        if (order != 0) return order
    }
    return firstParts.size.compareTo(secondParts.size)
}

// Numbers compare as numbers and come before words.
private fun comparePreReleasePart(
    first: String,
    second: String,
): Int {
    val firstNumber = first.toLongOrNull()
    val secondNumber = second.toLongOrNull()
    return when {
        firstNumber != null && secondNumber != null -> firstNumber.compareTo(secondNumber)
        firstNumber != null -> -1
        secondNumber != null -> 1
        else -> first.compareTo(second)
    }
}
