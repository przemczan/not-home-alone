package com.nothomealone.shell.confirm

/**
 * Runs a write the server marks `recentSignIn`, asking the member to confirm it's them when needed:
 * [RecentSignIn] in the app, which a ViewModel depends on through this so its tests can answer for the member.
 */
interface RecentSignInRunner {
    /** As [RecentSignIn.run]: [webPath] is the web page where the member makes the same change. */
    suspend fun <T> run(
        webPath: String,
        write: suspend () -> T,
    ): RecentSignInResult<T>
}

/** How a write run through [RecentSignIn.run] ended. */
sealed interface RecentSignInResult<out T> {
    /** The write was made, at once or after the member confirmed it's them. */
    data class Done<T>(
        val value: T,
    ) : RecentSignInResult<T>

    /** The member left "Confirm it's you" with Cancel, Back or a swipe: the write is dropped. */
    data object Cancelled : RecentSignInResult<Nothing>

    /** The member went on in a Custom Tab, where they make the change themselves (design 13.7). */
    data object HandedOff : RecentSignInResult<Nothing>
}
