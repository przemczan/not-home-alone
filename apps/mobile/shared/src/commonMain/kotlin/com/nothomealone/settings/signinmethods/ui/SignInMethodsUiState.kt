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
import com.nothomealone.settings.signinmethods.data.isValidSecondFactorName

/** Sign-in methods as the screen draws it (designs 13.1–13.13). */
data class SignInMethodsUiState(
    /** The cards: Password, Passkeys, Linked sign-ins, Authenticator apps and Recovery codes, in this order. */
    val methods: LoadState<SignInMethods> = LoadState.Loading,
    /** "Link {{provider}}" for each, in the instance's order; empty while the providers load, or when they failed. */
    val providersToLink: List<SsoProvider> = emptyList(),
    /** No provider is enabled and nothing is linked: the Linked sign-ins card says where providers come from (13.4). */
    val noProvider: Boolean = false,
    /** An admin's empty Linked sign-ins card offers "Set up a provider"; anyone else's says to ask an admin. */
    val isAdmin: Boolean = false,
    /** The warning alert over the cards (13.9), or null. */
    val banner: SecondStepBanner? = null,
    /**
     * "Add passkey" makes the passkey here, with the phone's passkey prompt; false, the server doesn't trust the
     * app's passkeys, and the button carries the arrow out to the web.
     */
    val passkeysInApp: Boolean = false,
    /** "Add app" asked the server for a setup key; its sheet opens once it answers. */
    val startingAuthenticatorApp: Boolean = false,
    /** The banner's "Save your recovery codes" is making them; their sheet opens once they're made. */
    val makingRecoveryCodes: Boolean = false,
    /** The sheet or dialog open over the screen, or null. */
    val overlay: SignInMethodsOverlay? = null,
)

/** The 13.9 alert of an admin who acts as a Parent until they finish their second step, on Sign-in methods and Settings. */
enum class SecondStepBanner {
    /** `secondFactorEnrolmentRequired`: "Add a second step", whose button opens 13.2. */
    AddSecondStep,

    /** `recoveryCodesRequired`: "Finish your second step", whose button makes the codes and opens 13.3. */
    SaveRecoveryCodes,
}

/** The banner the session's flags call for, as the web's SecondFactorBanner picks it. */
fun SignedInMember.secondStepBanner(): SecondStepBanner? =
    when {
        recoveryCodesRequired -> SecondStepBanner.SaveRecoveryCodes
        secondFactorEnrolmentRequired -> SecondStepBanner.AddSecondStep
        else -> null
    }

/** The one sheet or dialog open over Sign-in methods. */
sealed interface SignInMethodsOverlay {
    /** "Add an authenticator app" (13.2), or its expired setup (13.13). */
    data class AddAuthenticatorApp(
        val enrolment: TotpEnrolment,
        val name: String,
        /** Digits only, at most [TOTP_CODE_LENGTH]. */
        val code: String = "",
        /** The server refused the last code: the web's "That code is wrong…" under the field. */
        val wrongCode: Boolean = false,
        /** The setup key ran out: the steps give way to "This QR code expired" with "Start again". */
        val expired: Boolean = false,
        /** "Start again" is asking for a new setup key. */
        val restarting: Boolean = false,
        val adding: Boolean = false,
    ) : SignInMethodsOverlay {
        val nameValid: Boolean get() = isValidSecondFactorName(name)

        /** "Add app" is on once the code holds its 6 digits and the name is valid. */
        val canAdd: Boolean get() = code.length == TOTP_CODE_LENGTH && nameValid && !expired && !adding && !restarting
    }

    /** "Save your recovery codes" (13.3), shown once: it closes only once [saved] is ticked. */
    data class RecoveryCodes(
        val codes: List<String>,
        /** "I saved my recovery codes". */
        val saved: Boolean = false,
    ) : SignInMethodsOverlay {
        /** "Done" is on, and only then can the sheet close. */
        val canDismiss: Boolean get() = saved
    }

    /** "Change your password" (13.5), or "Set a password" when [setting]. The typed password stays in the field. */
    data class Password(
        val setting: Boolean,
        /** Why the last password was refused, by this phone (its length) or by the server; empty when it wasn't. */
        val rejections: Set<PasswordRejection> = emptySet(),
        val saving: Boolean = false,
    ) : SignInMethodsOverlay

    /** A passkey's sheet (13.11): its name to change, and "Remove passkey". */
    data class Passkey(
        val passkey: PasskeyItem,
        val name: String,
        val saving: Boolean = false,
    ) : SignInMethodsOverlay {
        val canSave: Boolean get() = isValidSecondFactorName(name) && !saving
    }

    /**
     * "Add a passkey" (13.14), made in the app: its name, then "Create passkey", which opens the phone's passkey
     * prompt; [adding] while the prompt is open and the server takes the passkey.
     */
    data class AddPasskey(
        val name: String,
        val adding: Boolean = false,
    ) : SignInMethodsOverlay {
        val canAdd: Boolean get() = isValidSecondFactorName(name) && !adding
    }

    /** A dialog that asks before a change (13.10, 13.12), with the target's own words. */
    data class Confirm(
        val target: ConfirmTarget,
        val working: Boolean = false,
    ) : SignInMethodsOverlay
}

/** What a [SignInMethodsOverlay.Confirm] dialog asks about. */
sealed interface ConfirmTarget {
    data class Passkey(
        val passkey: PasskeyItem,
    ) : ConfirmTarget

    data class AuthenticatorApp(
        val app: TotpItem,
        /** The member's last app, and they aren't an admin: removing it turns the second step off ("lastBody"). */
        val turnsSecondStepOff: Boolean,
    ) : ConfirmTarget

    data object Password : ConfirmTarget

    data class LinkedSignIn(
        val link: SsoLinkItem,
    ) : ConfirmTarget

    /** "Make new recovery codes?": the old ones stop working at once. */
    data object NewRecoveryCodes : ConfirmTarget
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
     * The server kept [target]: [refusal] is [SignInMethodsRefusal.LastSecondFactor] (the web's
     * `signInMethods.lastForAdmin`) or [SignInMethodsRefusal.LastSignInMethod] (the target's `onlyMethod`).
     */
    data class NotRemoved(
        val target: ConfirmTarget,
        val refusal: SignInMethodsRefusal,
    ) : SignInMethodsNotice

    /** Any other failure: the server refused, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : SignInMethodsNotice
}
