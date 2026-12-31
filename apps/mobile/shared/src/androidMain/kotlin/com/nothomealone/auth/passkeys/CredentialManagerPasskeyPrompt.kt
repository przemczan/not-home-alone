package com.nothomealone.auth.passkeys

import android.util.Log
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
import com.nothomealone.applock.AppTrips
import com.nothomealone.platform.ShownActivity

/**
 * [PasskeyPrompt] through Credential Manager, over the app's activity, in both builds: the F-Droid build
 * reaches the framework's providers from Android 14, and the Play build Play services' before that too.
 */
class CredentialManagerPasskeyPrompt(
    private val shownActivity: ShownActivity,
    private val trips: AppTrips,
) : PasskeyPrompt {
    override suspend fun create(optionsJson: String): PasskeyPromptResult {
        // The prompt shows over an activity; with none on screen there is nothing to show it over.
        val activity = shownActivity.current ?: return noActivity("create")
        return try {
            trips
                .during { CredentialManager.create(activity).createCredential(activity, CreatePublicKeyCredentialRequest(optionsJson)) }
                .toPromptResult()
        } catch (failure: CreateCredentialException) {
            failure.toPromptResult()
        }
    }

    override suspend fun get(optionsJson: String): PasskeyPromptResult {
        val activity = shownActivity.current ?: return noActivity("get")
        val request = GetCredentialRequest(listOf(GetPublicKeyCredentialOption(optionsJson)))
        return try {
            trips
                .during { CredentialManager.create(activity).getCredential(activity, request) }
                .credential
                .toPromptResult()
        } catch (failure: GetCredentialException) {
            failure.toPromptResult()
        }
    }
}

private fun noActivity(ceremony: String): PasskeyPromptResult {
    Log.w(PASSKEY_LOG_TAG, "passkey $ceremony falls back to the browser: no activity on screen to show the prompt over")
    return PasskeyPromptResult.Unavailable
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
// The failure is logged, as the fallback hides it from the member.
internal fun CreateCredentialException.toPromptResult(): PasskeyPromptResult =
    if (this is CreateCredentialCancellationException) {
        PasskeyPromptResult.Cancelled
    } else {
        logFallback("create", this, type)
        PasskeyPromptResult.Unavailable
    }

internal fun GetCredentialException.toPromptResult(): PasskeyPromptResult =
    if (this is GetCredentialCancellationException) {
        PasskeyPromptResult.Cancelled
    } else {
        logFallback("get", this, type)
        PasskeyPromptResult.Unavailable
    }

/**
 * Logs why a passkey [ceremony] falls back to the browser: the exception's class, its Credential Manager
 * [type] and message, which name the failure (such as asset links that couldn't be verified) and hold no
 * secret; the options and answers are never logged.
 */
private fun logFallback(
    ceremony: String,
    failure: Exception,
    type: String,
) {
    Log.w(PASSKEY_LOG_TAG, "passkey $ceremony falls back to the browser: ${failure::class.java.name} type=$type message=${failure.message}")
}

internal const val PASSKEY_LOG_TAG = "NHA-Passkeys"
