package com.nothomealone.auth.passkeys

import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.PasswordCredential
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialNoCreateOptionException
import androidx.credentials.exceptions.CreateCredentialUnknownException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.GetCredentialUnknownException
import androidx.credentials.exceptions.NoCredentialException
import androidx.credentials.exceptions.domerrors.SecurityError
import androidx.credentials.exceptions.publickeycredential.CreatePublicKeyCredentialDomException
import androidx.credentials.exceptions.publickeycredential.GetPublicKeyCredentialDomException
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** How Credential Manager's answers and failures map to the prompt's results, which decide the fallback. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class CredentialManagerPasskeyPromptTest {
    @Test
    fun aNewPasskeyAnswersItsRegistrationJson() {
        val json = """{"id":"new","rawId":"new","type":"public-key","response":{}}"""

        assertEquals(PasskeyPromptResult.Answered(json), CreatePublicKeyCredentialResponse(json).toPromptResult())
    }

    @Test
    fun aPasskeyAnswersItsAuthenticationJson() {
        val json = """{"id":"key","rawId":"key","type":"public-key","response":{}}"""

        assertEquals(PasskeyPromptResult.Answered(json), PublicKeyCredential(json).toPromptResult())
    }

    @Test
    fun anotherKindOfCredentialIsUnavailable() {
        assertEquals(PasskeyPromptResult.Unavailable, PasswordCredential("anna", "secret").toPromptResult())
    }

    @Test
    fun closingThePromptIsCancelled() {
        assertEquals(PasskeyPromptResult.Cancelled, CreateCredentialCancellationException().toPromptResult())
        assertEquals(PasskeyPromptResult.Cancelled, GetCredentialCancellationException().toPromptResult())
    }

    @Test
    fun noProviderNoPasskeyUnverifiedAssetLinksAndOtherErrorsFallBack() {
        listOf(
            CreateCredentialNoCreateOptionException(),
            CreatePublicKeyCredentialDomException(SecurityError(), "The app isn't trusted by the relying party"),
            CreateCredentialUnknownException(),
        ).forEach { assertEquals(PasskeyPromptResult.Unavailable, it.toPromptResult()) }
        listOf(
            GetCredentialProviderConfigurationException(),
            NoCredentialException(),
            GetPublicKeyCredentialDomException(SecurityError(), "The app isn't trusted by the relying party"),
            GetCredentialUnknownException(),
        ).forEach { assertEquals(PasskeyPromptResult.Unavailable, it.toPromptResult()) }
    }
}
