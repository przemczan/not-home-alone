package com.nothomealone.settings.signinmethods.ui

import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.SsoProvider
import com.nothomealone.settings.signinmethods.data.SsoProviderKind
import com.nothomealone.settings.signinmethods.data.TotpItem
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/**
 * Sign-in methods, seen on 16 December 2026 at 11:00 in Warsaw,
 * on a server that trusts the app's passkeys unless a state says not.
 */
internal object SignInMethodsStates {
    val now: Instant = Instant.parse("2026-12-16T10:00:00Z")
    val clock = PhoneClock(zone = TimeZone.of("Europe/Warsaw"), today = LocalDate(2026, 12, 16))

    val pixel =
        PasskeyItem(
            id = "passkey-1",
            name = "Pixel 8",
            createdAt = Instant.parse("2026-12-12T09:00:00Z"),
            lastUsedAt = Instant.parse("2026-12-16T08:00:00Z"),
        )

    val laptop =
        PasskeyItem(
            id = "passkey-2",
            name = "Laptop",
            createdAt = Instant.parse("2026-11-03T18:00:00Z"),
            lastUsedAt = Instant.parse("2026-12-14T19:00:00Z"),
        )

    val google =
        SsoLinkItem(
            id = "link-1",
            providerId = "google",
            providerKind = SsoProviderKind.Google,
            providerName = "Google",
            providerEnabled = true,
            email = "anna.nowak@gmail.com",
            createdAt = Instant.parse("2026-11-02T18:00:00Z"),
            lastUsedAt = Instant.parse("2026-12-10T07:00:00Z"),
        )

    val github = SsoProvider(id = "github", kind = SsoProviderKind.GitHub, name = "GitHub")

    val aegis =
        TotpItem(
            id = "totp-1",
            name = "Aegis",
            createdAt = Instant.parse("2026-11-02T18:30:00Z"),
            lastUsedAt = Instant.parse("2026-12-10T07:01:00Z"),
        )

    /** Anna, an admin: a password, two passkeys, Google, Aegis and 8 of 10 recovery codes. */
    val anna =
        SignInMethods(
            hasPassword = true,
            passkeys = listOf(pixel, laptop),
            linkedSignIns = listOf(google),
            authenticatorApps = listOf(aegis),
            recoveryCodes = RecoveryCodesState.Available(8),
            secondFactorRequired = true,
        )

    /** Tomek, just made an admin: his password and nothing else. */
    val tomek =
        SignInMethods(
            hasPassword = true,
            passkeys = emptyList(),
            linkedSignIns = emptyList(),
            authenticatorApps = emptyList(),
            recoveryCodes = RecoveryCodesState.NotNeeded,
            secondFactorRequired = false,
        )

    fun loaded(
        methods: SignInMethods = anna,
        providersToLink: List<SsoProvider> = listOf(github),
        noProvider: Boolean = false,
        isAdmin: Boolean = true,
        banner: SecondStepBanner? = null,
        passkeysInApp: Boolean = true,
    ) = SignInMethodsUiState(
        methods = LoadState.Content(methods, now),
        providersToLink = providersToLink,
        noProvider = noProvider,
        isAdmin = isAdmin,
        banner = banner,
        passkeysInApp = passkeysInApp,
    )

    /** No provider is set up, and Anna has linked none. */
    fun noProvider(isAdmin: Boolean = true) =
        loaded(methods = anna.copy(linkedSignIns = emptyList()), providersToLink = emptyList(), noProvider = true, isAdmin = isAdmin)
}
