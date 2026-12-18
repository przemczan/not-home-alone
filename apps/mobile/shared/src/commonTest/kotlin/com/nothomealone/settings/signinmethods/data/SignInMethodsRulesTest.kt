package com.nothomealone.settings.signinmethods.data

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Instant

class SignInMethodsRulesTest {
    private val at = Instant.parse("2026-12-01T10:00:00Z")
    private val passkey = PasskeyItem("pk-1", "Pixel 8", at, null)
    private val app = TotpItem("totp-1", "Aegis", at, null)
    private val google = SsoProvider("p-google", SsoProviderKind.Google, "Google")
    private val github = SsoProvider("p-github", SsoProviderKind.GitHub, "GitHub")
    private val googleLink =
        SsoLinkItem(
            "l-1",
            google.id,
            SsoProviderKind.Google,
            "Google",
            providerEnabled = true,
            email = "anna@example.com",
            createdAt = at,
            lastUsedAt = null,
        )

    private fun methods(
        hasPassword: Boolean = true,
        passkeys: List<PasskeyItem> = emptyList(),
        links: List<SsoLinkItem> = emptyList(),
        apps: List<TotpItem> = emptyList(),
        admin: Boolean = false,
    ) = SignInMethods(
        hasPassword = hasPassword,
        passkeys = passkeys,
        linkedSignIns = links,
        authenticatorApps = apps,
        recoveryCodes = RecoveryCodesState.NotNeeded,
        secondFactorRequired = admin,
    )

    @Test
    fun thePasswordGoesOnlyWhenAnotherWayToSignInStays() {
        assertFalse(methods().canRemovePassword())
        assertFalse(methods(hasPassword = false, passkeys = listOf(passkey)).canRemovePassword())
        assertTrue(methods(passkeys = listOf(passkey)).canRemovePassword())
        assertTrue(methods(links = listOf(googleLink)).canRemovePassword())
        // An authenticator app is a second step, not a way to sign in.
        assertFalse(methods(apps = listOf(app)).canRemovePassword())
    }

    @Test
    fun aPasskeyGoesOnlyWhenItLeavesAWayToSignInAndAnAdminsSecondFactor() {
        assertFalse(methods(hasPassword = false, passkeys = listOf(passkey)).canRemovePasskey())
        assertTrue(methods(passkeys = listOf(passkey)).canRemovePasskey())
        assertFalse(methods(passkeys = listOf(passkey), admin = true).canRemovePasskey())
        assertTrue(methods(passkeys = listOf(passkey), apps = listOf(app), admin = true).canRemovePasskey())
    }

    @Test
    fun anAdminKeepsTheirLastSecondFactor() {
        assertTrue(methods(apps = listOf(app)).canRemoveSecondFactor())
        assertFalse(methods(apps = listOf(app), admin = true).canRemoveSecondFactor())
        assertTrue(methods(apps = listOf(app, app.copy(id = "totp-2")), admin = true).canRemoveSecondFactor())
    }

    @Test
    fun aLinkedSignInGoesOnlyWhenAnotherWayToSignInStays() {
        assertFalse(methods(hasPassword = false, links = listOf(googleLink)).canUnlink())
        assertTrue(methods(links = listOf(googleLink)).canUnlink())
    }

    @Test
    fun threeCodesLeftOrFewerIsLow() {
        assertFalse(RecoveryCodesState.NotNeeded.isLow())
        assertFalse(RecoveryCodesState.Available(4).isLow())
        assertTrue(RecoveryCodesState.Available(3).isLow())
        assertTrue(RecoveryCodesState.Available(0).isLow())
    }

    @Test
    fun theProvidersToLinkAreThoseNotLinkedYetInTheInstancesOrder() {
        assertEquals(listOf(github), methods(links = listOf(googleLink)).providersToLink(listOf(google, github)))
        assertEquals(listOf(github, google), methods().providersToLink(listOf(github, google)))
    }

    @Test
    fun aNameTakesOneTo60CharactersOnceTrimmed() {
        assertFalse(isValidSecondFactorName("   "))
        assertTrue(isValidSecondFactorName("  Phone  "))
        assertTrue(isValidSecondFactorName("a".repeat(SECOND_FACTOR_NAME_MAX_LENGTH)))
        assertFalse(isValidSecondFactorName("a".repeat(SECOND_FACTOR_NAME_MAX_LENGTH + 1)))
    }

    @Test
    fun aPasswordTakes12To256Characters() {
        assertEquals(PasswordRejection.TooShort, passwordLengthRejection("a".repeat(PASSWORD_MIN_LENGTH - 1)))
        assertEquals(null, passwordLengthRejection("a".repeat(PASSWORD_MIN_LENGTH)))
        assertEquals(null, passwordLengthRejection("a".repeat(PASSWORD_MAX_LENGTH)))
        assertEquals(PasswordRejection.TooLong, passwordLengthRejection("a".repeat(PASSWORD_MAX_LENGTH + 1)))
    }
}
