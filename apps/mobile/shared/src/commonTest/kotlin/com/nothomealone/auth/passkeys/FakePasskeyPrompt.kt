package com.nothomealone.auth.passkeys

import kotlinx.coroutines.CompletableDeferred

/**
 * A [PasskeyPrompt] that offers a passkey answering [answer], or waits for [gate] when it is set, so a test
 * can act while the prompt is open. It makes none.
 */
class FakePasskeyPrompt : PasskeyPrompt {
    var answer: PasskeyPromptResult = PasskeyPromptResult.Answered(ANSWER)
    var gate: CompletableDeferred<PasskeyPromptResult>? = null

    /** The options of every prompt shown, in order. */
    val asked = mutableListOf<String>()

    /** Completes once the prompt was shown. */
    val shown = CompletableDeferred<Unit>()

    override suspend fun create(optionsJson: String): PasskeyPromptResult = PasskeyPromptResult.Unavailable

    override suspend fun get(optionsJson: String): PasskeyPromptResult {
        asked += optionsJson
        shown.complete(Unit)
        return gate?.await() ?: answer
    }

    companion object {
        /** An `AuthenticationResponseJSON` as Credential Manager gives it. */
        const val ANSWER =
            """{"id":"cred-1","rawId":"cred-1","type":"public-key","response":{"clientDataJSON":"cd","authenticatorData":"ad","signature":"sig","userHandle":"uh"},"clientExtensionResults":{}}"""
    }
}
