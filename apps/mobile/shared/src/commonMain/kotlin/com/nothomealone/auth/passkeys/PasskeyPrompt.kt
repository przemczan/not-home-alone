package com.nothomealone.auth.passkeys

/**
 * The system's passkey prompt: Android's Credential Manager in both builds, which makes or offers a passkey
 * for the server's relying party once the server's asset links name the app
 * (docs/mobile-app/decisions/0025-native-passkeys-on-android.md). The options and answers are the WebAuthn
 * JSON forms the server speaks, passed through as they are. [NativePasskeys] decides when to use it.
 */
interface PasskeyPrompt {
    /** Whether this app has a prompt at all; false, every passkey goes through the browser. */
    val isSupported: Boolean get() = true

    /** Makes a new passkey for [optionsJson], `PublicKeyCredentialCreationOptionsJSON`. */
    suspend fun create(optionsJson: String): PasskeyPromptResult

    /** Offers the member's passkeys for [optionsJson], `PublicKeyCredentialRequestOptionsJSON`. */
    suspend fun get(optionsJson: String): PasskeyPromptResult

    /**
     * No prompt at all: iOS (docs/mobile-app/decisions/0035-sign-in-and-live-updates-on-ios.md) and the
     * desktop JVM the tests run on.
     */
    object Unavailable : PasskeyPrompt {
        override val isSupported: Boolean = false

        override suspend fun create(optionsJson: String): PasskeyPromptResult = PasskeyPromptResult.Unavailable

        override suspend fun get(optionsJson: String): PasskeyPromptResult = PasskeyPromptResult.Unavailable
    }
}

/** What the passkey prompt answered. */
sealed interface PasskeyPromptResult {
    /** The passkey's answer: `RegistrationResponseJSON` for [PasskeyPrompt.create], `AuthenticationResponseJSON` for [PasskeyPrompt.get]. */
    data class Answered(
        val responseJson: String,
    ) : PasskeyPromptResult

    /** The member closed the prompt. */
    data object Cancelled : PasskeyPromptResult

    /**
     * Passkeys can't work in the app here: the phone has no passkey provider, Credential Manager couldn't
     * verify the server's asset links (a server on a LAN or Tailscale only), no passkey of the member's is on
     * hand, or any other error.
     */
    data object Unavailable : PasskeyPromptResult
}
