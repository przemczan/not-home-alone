package com.nothomealone.settings.signinmethods.ui

import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.SignInMethodsRefusal
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.SsoProvider
import com.nothomealone.settings.signinmethods.data.TOTP_CODE_LENGTH
import com.nothomealone.settings.signinmethods.data.TotpEnrolment
import com.nothomealone.settings.signinmethods.data.TotpItem
import com.nothomealone.settings.signinmethods.data.canRemovePasskey
import com.nothomealone.settings.signinmethods.data.canRemovePassword
import com.nothomealone.settings.signinmethods.data.canRemoveSecondFactor
import com.nothomealone.settings.signinmethods.data.canUnlink
import com.nothomealone.settings.signinmethods.data.isValidSecondFactorName

/** Sign-in methods as the screen draws it. */
data class SignInMethodsUiState(
    val methods: LoadState<SignInMethods> = LoadState.Loading,
    /** An account to add for each, in the instance's order; empty while the providers load, or when they failed. */
    val providersToLink: List<SsoProvider> = emptyList(),
    /** No provider is enabled and nothing is linked: "Add a way to sign in" says where providers come from. */
    val noProvider: Boolean = false,
    /** With no provider an admin is offered "Set up a provider"; anyone else is told to ask an admin. */
    val isAdmin: Boolean = false,
    /** What needs doing before all else, or null. */
    val banner: SecondStepBanner? = null,
    /**
     * "Add a passkey" makes it here, with the phone's passkey prompt; false, the server doesn't trust the app's
     * passkeys, and the button carries the arrow out to the web.
     */
    val passkeysInApp: Boolean = false,
    /** A setup key for an authenticator app was asked for; its panel opens once the server answers. */
    val startingAuthenticatorApp: Boolean = false,
    /** The banner's tap is making the recovery codes; their panel opens once they're made. */
    val makingRecoveryCodes: Boolean = false,
    /** What is open from the dock, or null. */
    val overlay: SignInMethodsOverlay? = null,
    val offline: Boolean = false,
)

/** What is asked first of an admin who acts as a Parent until they finish their second step, on Sign-in methods and Settings. */
enum class SecondStepBanner {
    /** `secondFactorEnrolmentRequired`: "Add a second step", which opens the ways to add. */
    AddSecondStep,

    /** `recoveryCodesRequired`: "Finish your second step", which makes the codes and shows them. */
    SaveRecoveryCodes,
}

/** The banner the session's flags call for, as the web's SecondFactorBanner picks it. */
fun SignedInMember.secondStepBanner(): SecondStepBanner? =
    when {
        recoveryCodesRequired -> SecondStepBanner.SaveRecoveryCodes
        secondFactorEnrolmentRequired -> SecondStepBanner.AddSecondStep
        else -> null
    }

/** What is open from the dock of Sign-in methods. */
sealed interface SignInMethodsOverlay {
    /** "Add a way to sign in": every way the member can add. */
    data object AddMethod : SignInMethodsOverlay

    /** One [method], to change or to remove. */
    data class Method(
        val method: SignInMethod,
    ) : SignInMethodsOverlay

    /** How many recovery codes are left, and making new ones, which stops the old ones at once. */
    data class RecoveryCodesLeft(
        val making: Boolean = false,
    ) : SignInMethodsOverlay

    /** "Add an authenticator app": first the key to add to it, then, [enteringCode], the code it shows; or its expired setup. */
    data class AddAuthenticatorApp(
        val enrolment: TotpEnrolment,
        val name: String,
        val enteringCode: Boolean = false,
        /** Digits only, at most [TOTP_CODE_LENGTH]. */
        val code: String = "",
        /** The server refused the last code: the web's "That code is wrong…" under the field. */
        val wrongCode: Boolean = false,
        /** The setup key ran out: the steps give way to "This QR code expired" with "Start again". */
        val expired: Boolean = false,
        /** "Start again" is asking for a new setup key. */
        val restarting: Boolean = false,
        val adding: Boolean = false,
        /** The name it started with. */
        private val defaultName: String = name,
    ) : SignInMethodsOverlay {
        val nameValid: Boolean get() = isValidSecondFactorName(name)

        /** Something is typed, which closing the setup would lose. */
        val changed: Boolean get() = code.isNotEmpty() || name != defaultName

        /** "Add the app" is on once the code holds its 6 digits and the name is valid. */
        val canAdd: Boolean get() = code.length == TOTP_CODE_LENGTH && nameValid && !expired && !adding && !restarting
    }

    /** The recovery codes, shown only once: the panel stays until the member says they saved them. */
    data class RecoveryCodes(
        val codes: List<String>,
    ) : SignInMethodsOverlay

    /** "Change the password", or "Set a password" when [setting]. The typed password stays in the field. */
    data class Password(
        val setting: Boolean,
        /** Why the last password was refused, by this phone (its length) or by the server; empty when it wasn't. */
        val rejections: Set<PasswordRejection> = emptySet(),
        val saving: Boolean = false,
    ) : SignInMethodsOverlay

    /** A passkey's name, to change. */
    data class RenamePasskey(
        val passkey: PasskeyItem,
        val name: String,
        val saving: Boolean = false,
    ) : SignInMethodsOverlay {
        val canSave: Boolean get() = isValidSecondFactorName(name) && !saving
    }

    /**
     * A new passkey, made in the app: its name, then "Make the passkey", which opens the phone's passkey
     * prompt; [adding] while the prompt is open and the server takes the passkey.
     */
    data class AddPasskey(
        val name: String,
        val adding: Boolean = false,
    ) : SignInMethodsOverlay {
        val canAdd: Boolean get() = isValidSecondFactorName(name) && !adding
    }

    /** Asks before [method] is removed or unlinked. */
    data class Confirm(
        val method: SignInMethod,
        /** The member's last app, and they aren't an admin: removing it turns the second step off. */
        val turnsSecondStepOff: Boolean = false,
        val working: Boolean = false,
    ) : SignInMethodsOverlay
}

/** One way the member signs in, or their second step, as its row on the screen. */
sealed interface SignInMethod {
    data class Passkey(
        val passkey: PasskeyItem,
    ) : SignInMethod

    data class AuthenticatorApp(
        val app: TotpItem,
    ) : SignInMethod

    data object Password : SignInMethod

    data class LinkedAccount(
        val link: SsoLinkItem,
    ) : SignInMethod
}

/** Whether [method] can go, by the server's rules for the last way of signing in and an admin's last second factor. */
internal fun SignInMethods.canRemove(method: SignInMethod): Boolean =
    when (method) {
        is SignInMethod.Passkey -> canRemovePasskey()
        is SignInMethod.AuthenticatorApp -> canRemoveSecondFactor()
        SignInMethod.Password -> canRemovePassword()
        is SignInMethod.LinkedAccount -> canUnlink()
    }

/** A snackbar on Sign-in methods. */
sealed interface SignInMethodsNotice {
    data object AuthenticatorAppAdded : SignInMethodsNotice

    data object AuthenticatorAppRemoved : SignInMethodsNotice

    /** Changed or set: the web says "Password changed." for both. */
    data object PasswordChanged : SignInMethodsNotice

    data object PasswordRemoved : SignInMethodsNotice

    data object PasskeyAdded : SignInMethodsNotice

    data object PasskeyRenamed : SignInMethodsNotice

    data object PasskeyRemoved : SignInMethodsNotice

    data object Unlinked : SignInMethodsNotice

    /** No app on the phone opens the `otpauth://` link: the setup key is the way. */
    data object NoAuthenticatorApp : SignInMethodsNotice

    /**
     * The server kept [method]: [refusal] is [SignInMethodsRefusal.LastSecondFactor] (the web's
     * `signInMethods.lastForAdmin`) or [SignInMethodsRefusal.LastSignInMethod] (the method's `onlyMethod`).
     */
    data class NotRemoved(
        val method: SignInMethod,
        val refusal: SignInMethodsRefusal,
    ) : SignInMethodsNotice

    /** Any other failure: the server refused, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : SignInMethodsNotice
}
