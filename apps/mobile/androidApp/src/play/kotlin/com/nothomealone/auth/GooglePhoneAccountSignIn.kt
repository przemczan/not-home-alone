package com.nothomealone.auth

import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import com.nothomealone.applock.AppTrips
import com.nothomealone.platform.ShownActivity

/**
 * [PhoneAccountSignIn] through Credential Manager's "Sign in with Google": the system's account picker
 * over the app's activity, for an ID token issued to the publisher's [serverClientId], which the family's
 * server checks. Empty [serverClientId] turns it off (apps/mobile/google-sign-in/README.md).
 */
class GooglePhoneAccountSignIn(
    private val shownActivity: ShownActivity,
    private val trips: AppTrips,
    private val serverClientId: String,
) : PhoneAccountSignIn {
    override val isAvailable: Boolean = serverClientId.isNotEmpty()

    override suspend fun getIdToken(nonce: String): PhoneAccountSignInResult {
        // The picker shows over an activity; with none on screen there is nothing to show it over.
        val activity = shownActivity.current ?: return PhoneAccountSignInResult.Failed
        val option =
            GetGoogleIdOption
                .Builder()
                // Every Google account on the phone, not only those that signed in to the app before.
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(serverClientId)
                .setNonce(nonce)
                .build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        return try {
            val credential = trips.during { CredentialManager.create(activity).getCredential(activity, request) }.credential
            if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                PhoneAccountSignInResult.Token(GoogleIdTokenCredential.createFrom(credential.data).idToken)
            } else {
                PhoneAccountSignInResult.Failed
            }
        } catch (_: GetCredentialCancellationException) {
            PhoneAccountSignInResult.Cancelled
        } catch (_: NoCredentialException) {
            PhoneAccountSignInResult.NoAccount
        } catch (_: GetCredentialException) {
            PhoneAccountSignInResult.Failed
        } catch (_: GoogleIdTokenParsingException) {
            PhoneAccountSignInResult.Failed
        }
    }
}
