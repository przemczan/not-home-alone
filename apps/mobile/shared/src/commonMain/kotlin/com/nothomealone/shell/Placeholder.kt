package com.nothomealone.shell

/**
 * Marks a stand-in the shell registers for a screen the app doesn't have yet, such as a module's
 * "Coming to the app" screen. A real entry registered with the same key replaces it ([replacingPlaceholders]).
 */
interface Placeholder

/** One entry per key, in the order registered: a real entry wins over a [Placeholder] of the same key. */
fun <T : Any> replacingPlaceholders(
    entries: List<T>,
    key: (T) -> String,
): List<T> = entries.groupBy(key).values.map { sameKey -> sameKey.firstOrNull { it !is Placeholder } ?: sameKey.first() }
