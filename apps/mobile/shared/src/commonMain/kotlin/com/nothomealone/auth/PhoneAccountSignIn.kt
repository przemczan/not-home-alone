package com.nothomealone.auth

/**
 * Signing in with a Google account already on the phone, through the system's own account picker, so the
 * member never leaves the app. Only the Play build has it; the F-Droid build binds [Unavailable], as the
 * picker needs Google's non-free libraries (docs/mobile-app/decisions/0011).
 */
interface PhoneAccountSignIn {
    /** Whether this build can show the picker at all; false hides "Continue with Google". */
    val isAvailable: Boolean

    /** Shows the picker and answers the chosen account's ID token, which carries [nonce]. */
    suspend fun getIdToken(nonce: String): PhoneAccountSignInResult

    /** The build without it: the F-Droid build, and the desktop JVM the tests run on. */
    object Unavailable : PhoneAccountSignIn {
        override val isAvailable = false

        override suspend fun getIdToken(nonce: String): PhoneAccountSignInResult = PhoneAccountSignInResult.Failed
    }
}

/** What the account picker answered. */
sealed interface PhoneAccountSignInResult {
    data class Token(
        val idToken: String,
    ) : PhoneAccountSignInResult

    /** The member closed the picker. */
    data object Cancelled : PhoneAccountSignInResult

    /** The phone has no Google account to pick. */
    data object NoAccount : PhoneAccountSignInResult

    data object Failed : PhoneAccountSignInResult
}
