package com.nothomealone.shell.confirm

/**
 * Runs a write the server marks `recentSignIn`, asking the member to confirm it's them when needed:
 * [RecentSignIn] in the app, which a ViewModel depends on through this so its tests can answer for the member.
 */
interface RecentSignInRunner {
    /**
     * As [RecentSignIn.run]: [webPath] is the web page where the member makes the same change, and [act] what they are
     * doing, which the question says when it is known.
     */
    suspend fun <T> run(
        webPath: String,
        act: ConfirmedAct? = null,
        write: suspend () -> T,
    ): RecentSignInResult<T>
}

/** What the member is doing when they are asked to confirm it's them. */
enum class ConfirmedAct {
    ChangingSignInMethods,
    DeletingAccount,
    UpdatingServer,
    ChangingUpdateBranch,
    ManagingMembers,
    ChangingFamily,
    SwitchingModule,
}

/** How a write run through [RecentSignIn.run] ended. */
sealed interface RecentSignInResult<out T> {
    /** The write was made, at once or after the member confirmed it's them. */
    data class Done<T>(
        val value: T,
    ) : RecentSignInResult<T>

    /** The member left "Confirm it's you" with the cross, Back or a swipe: the write is dropped. */
    data object Cancelled : RecentSignInResult<Nothing>

    /** The member went on in a Custom Tab, where they make the change themselves (design 13.7). */
    data object HandedOff : RecentSignInResult<Nothing>
}
