package com.nothomealone.auth

/**
 * Clears one kind of the member's data from the phone when the session ends, by signing out or by a
 * `401` (docs/mobile-app/decisions/0006). Each feature registers its own in Koin, bound to this type,
 * such as the database or the upload resume state; theme, language and the server's address are kept.
 */
fun interface SignOutCleaner {
    suspend fun clear()
}

/**
 * Counts the member's changes still waiting to be sent, such as the shopping list's outbox, which Profile
 * asks about before signing out. Registered in Koin like [SignOutCleaner].
 */
fun interface QueuedChangesCounter {
    suspend fun queuedChanges(): Int
}

/** Ends the session on the phone when the server says it has ended: a `401`, or the socket's close code 4401. */
fun interface SessionEnded {
    suspend fun sessionEnded()
}
