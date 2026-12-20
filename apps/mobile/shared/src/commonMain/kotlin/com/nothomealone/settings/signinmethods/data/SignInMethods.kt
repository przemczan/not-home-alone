package com.nothomealone.settings.signinmethods.data

import kotlin.time.Instant

/** The member's own ways of signing in and second steps, as Account › Sign-in methods shows them (design 13.1). */
data class SignInMethods(
    val hasPassword: Boolean,
    val passkeys: List<PasskeyItem>,
    val linkedSignIns: List<SsoLinkItem>,
    val authenticatorApps: List<TotpItem>,
    val recoveryCodes: RecoveryCodesState,
    /** The member is an admin, who must keep a second factor: the last can't be removed. */
    val secondFactorRequired: Boolean,
) {
    /** How many ways of signing in the member has: the password, each passkey and each linked sign-in. */
    val signInMethodCount: Int get() = (if (hasPassword) 1 else 0) + passkeys.size + linkedSignIns.size

    /** Passkeys and authenticator apps, which an admin must keep at least one of. */
    val secondFactorCount: Int get() = passkeys.size + authenticatorApps.size
}

data class PasskeyItem(
    val id: String,
    val name: String,
    val createdAt: Instant,
    val lastUsedAt: Instant?,
)

data class TotpItem(
    val id: String,
    val name: String,
    val createdAt: Instant,
    val lastUsedAt: Instant?,
)

/** The kind of an SSO provider; [Oidc] is the generic one, which a kind this build doesn't know reads as. */
enum class SsoProviderKind {
    Google,
    GitHub,
    Facebook,
    Microsoft,
    Apple,
    Oidc,
    ;

    companion object {
        /**
         * The kind the API names: the client reads it as a plain string (apps/mobile/scripts/fix-openapi.ts), as a
         * later server may add kinds, which show as a generic provider rather than fail the answer.
         */
        fun fromApi(kind: String): SsoProviderKind =
            when (kind) {
                "google" -> Google
                "github" -> GitHub
                "facebook" -> Facebook
                "microsoft" -> Microsoft
                "apple" -> Apple
                else -> Oidc
            }
    }
}

data class SsoLinkItem(
    val id: String,
    val providerId: String,
    val providerKind: SsoProviderKind,
    val providerName: String,
    /** False when an admin switched the provider off: the link stays, but can't sign in. */
    val providerEnabled: Boolean,
    val email: String?,
    val createdAt: Instant,
    val lastUsedAt: Instant?,
)

/** A provider the instance offers, which the member may link (design 13.4). */
data class SsoProvider(
    val id: String,
    val kind: SsoProviderKind,
    val name: String,
)

/** The recovery codes card (13.1, 13.10): codes exist only once the member has a second step. */
sealed interface RecoveryCodesState {
    /** Signing in asks for no second step, so there are no codes to keep. */
    data object NotNeeded : RecoveryCodesState

    data class Available(
        val left: Int,
    ) : RecoveryCodesState
}

/** A started authenticator app setup (13.2), which ends at [expiresAt] if no code confirms it (13.13). */
data class TotpEnrolment(
    val enrolmentToken: String,
    /** The QR code as an `image/svg+xml` data URL. */
    val qrCode: String,
    val setupKey: String,
    /** The same secret as an `otpauth://` link, for an authenticator app on this phone. */
    val otpauthUri: String,
    val expiresAt: Instant,
)

/** An added authenticator app, with the codes shown once when it was the member's first second step. */
data class AddedAuthenticatorApp(
    val app: TotpItem,
    val recoveryCodes: List<String>?,
)

/** A passkey made in the app, with the codes shown once when it was the member's first second step. */
data class AddedPasskey(
    val passkey: PasskeyItem,
    val recoveryCodes: List<String>?,
)
