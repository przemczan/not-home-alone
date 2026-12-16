package com.nothomealone.auth

import kotlinx.coroutines.CompletableDeferred

/**
 * A [PhoneAccountSignIn] whose picker answers [answer], or waits for [gate] when it is set, so a test can
 * act while the picker is open.
 */
class FakePhoneAccountSignIn(
    override val isAvailable: Boolean = true,
) : PhoneAccountSignIn {
    var answer: PhoneAccountSignInResult = PhoneAccountSignInResult.Token("id-token-1")
    var gate: CompletableDeferred<PhoneAccountSignInResult>? = null

    /** The nonce of every picker shown, in order. */
    val nonces = mutableListOf<String>()

    /** Completes once the picker was shown. */
    val shown = CompletableDeferred<Unit>()

    override suspend fun getIdToken(nonce: String): PhoneAccountSignInResult {
        nonces += nonce
        shown.complete(Unit)
        return gate?.await() ?: answer
    }
}
