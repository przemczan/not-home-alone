package com.nothomealone.settings.signinmethods.data

/** At this many codes left or fewer, the recovery codes card warns the member (design 13.10). */
const val LOW_RECOVERY_CODES = 3

/** The longest name of a passkey or an authenticator app, as packages/contracts/src/sign-in-methods.ts sets it. */
const val SECOND_FACTOR_NAME_MAX_LENGTH = 60

/** The digits of an authenticator app's code. */
const val TOTP_CODE_LENGTH = 6

/** A passkey's or an authenticator app's name as the server takes it: 1 to [SECOND_FACTOR_NAME_MAX_LENGTH] once trimmed. */
fun isValidSecondFactorName(name: String): Boolean = name.trim().length in 1..SECOND_FACTOR_NAME_MAX_LENGTH

/** What the server would say of a new password's length, checked before sending it, or null when it fits. */
fun passwordLengthRejection(password: String): PasswordRejection? =
    when {
        password.length < PASSWORD_MIN_LENGTH -> PasswordRejection.TooShort
        password.length > PASSWORD_MAX_LENGTH -> PasswordRejection.TooLong
        else -> null
    }

/** The password can go only when another way of signing in stays (the server's `last-sign-in-method`). */
fun SignInMethods.canRemovePassword(): Boolean = hasPassword && signInMethodCount > 1

/** A passkey is both a way of signing in and a second factor: removing it must leave one of each it needs. */
fun SignInMethods.canRemovePasskey(): Boolean = signInMethodCount > 1 && canRemoveSecondFactor()

/** An admin's last second factor can't be removed (the server's `last-second-factor`). */
fun SignInMethods.canRemoveSecondFactor(): Boolean = !secondFactorRequired || secondFactorCount > 1

/** A linked sign-in can go only when another way of signing in stays. */
fun SignInMethods.canUnlink(): Boolean = signInMethodCount > 1

fun RecoveryCodesState.isLow(): Boolean = this is RecoveryCodesState.Available && left <= LOW_RECOVERY_CODES

/** The instance's providers the member hasn't linked yet, in the instance's order. */
fun SignInMethods.providersToLink(enabled: List<SsoProvider>): List<SsoProvider> {
    val linked = linkedSignIns.mapTo(mutableSetOf()) { it.providerId }
    return enabled.filterNot { it.id in linked }
}
