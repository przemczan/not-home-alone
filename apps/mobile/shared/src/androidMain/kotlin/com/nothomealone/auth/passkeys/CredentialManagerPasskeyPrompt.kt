package com.nothomealone.auth.passkeys

import androidx.credentials.CreateCredentialResponse
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.Credential
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.nothomealone.platform.ShownActivity

/**
 * [PasskeyPrompt] through Credential Manager, over the app's activity, in both builds: the F-Droid build
 * reaches the framework's providers from Android 14, and the Play build Play services' before that too.
 */
class CredentialManagerPasskeyPrompt(
    private val shownActivity: ShownActivity,
) : PasskeyPrompt {
    override suspend fun create(optionsJson: String): PasskeyPromptResult {
        // The prompt shows over an activity; with none on screen there is nothing to show it over.
        val activity = shownActivity.current ?: return PasskeyPromptResult.Unavailable
        return try {
            CredentialManager
                .create(activity)
                .createCredential(activity, CreatePublicKeyCredentialRequest(optionsJson))
                .toPromptResult()
        } catch (failure: CreateCredentialException) {
            failure.toPromptResult()
        }
    }

    override suspend fun get(optionsJson: String): PasskeyPromptResult {
        val activity = shownActivity.current ?: return PasskeyPromptResult.Unavailable
        val request = GetCredentialRequest(listOf(GetPublicKeyCredentialOption(optionsJson)))
        return try {
            CredentialManager
                .create(activity)
                .getCredential(activity, request)
                .credential
                .toPromptResult()
        } catch (failure: GetCredentialException) {
            failure.toPromptResult()
        }
    }
}

internal fun CreateCredentialResponse.toPromptResult(): PasskeyPromptResult =
    (this as? CreatePublicKeyCredentialResponse)?.let { PasskeyPromptResult.Answered(it.registrationResponseJson) }
        ?: PasskeyPromptResult.Unavailable

internal fun Credential.toPromptResult(): PasskeyPromptResult =
    (this as? PublicKeyCredential)?.let { PasskeyPromptResult.Answered(it.authenticationResponseJson) }
        ?: PasskeyPromptResult.Unavailable

// Only the member closing the prompt counts as cancelled. Every other failure, a WebAuthn DOM error such as
// asset links that couldn't be verified included, falls back to the browser: a cancel mistaken for one costs
// an extra Custom Tab, while a failure mistaken for a cancel would leave the member with no way through.
internal fun CreateCredentialException.toPromptResult(): PasskeyPromptResult =
    if (this is CreateCredentialCancellationException) PasskeyPromptResult.Cancelled else PasskeyPromptResult.Unavailable

internal fun GetCredentialException.toPromptResult(): PasskeyPromptResult =
    if (this is GetCredentialCancellationException) PasskeyPromptResult.Cancelled else PasskeyPromptResult.Unavailable
