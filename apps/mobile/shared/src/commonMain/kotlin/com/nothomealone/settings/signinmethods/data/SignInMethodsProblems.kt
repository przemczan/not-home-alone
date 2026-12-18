package com.nothomealone.settings.signinmethods.data

import com.nothomealone.data.api.ApiProblemException

/** Why the server refused a change of the member's sign-in methods (packages/contracts/src/problem.ts). */
sealed interface SignInMethodsRefusal {
    /** `last-second-factor`: an admin's last passkey or authenticator app. */
    data object LastSecondFactor : SignInMethodsRefusal

    /** `last-sign-in-method`: the member's only way of signing in. */
    data object LastSignInMethod : SignInMethodsRefusal

    /** `password-rejected`, with every reason the server gave. */
    data class PasswordRejected(
        val reasons: Set<PasswordRejection>,
    ) : SignInMethodsRefusal

    /** `second-factor-failed` while adding an authenticator app. */
    data class SecondFactorFailed(
        val failure: SecondFactorFailure,
    ) : SignInMethodsRefusal
}

enum class PasswordRejection(
    val reason: String,
) {
    TooShort("too-short"),
    TooLong("too-long"),
    Breached("breached"),
    Unchanged("unchanged"),
}

enum class SecondFactorFailure { WrongCode, EnrolmentExpired }

/** The bounds of a new password, as packages/contracts/src/accounts.ts sets them. */
const val PASSWORD_MIN_LENGTH = 12
const val PASSWORD_MAX_LENGTH = 256

object SignInMethodsProblemTypes {
    const val LAST_SECOND_FACTOR = "/problems/last-second-factor"
    const val LAST_SIGN_IN_METHOD = "/problems/last-sign-in-method"
    const val PASSWORD_REJECTED = "/problems/password-rejected"
    const val SECOND_FACTOR_FAILED = "/problems/second-factor-failed"
}

/** The refusal this problem names, or null for any other problem. */
fun ApiProblemException.toSignInMethodsRefusal(): SignInMethodsRefusal? =
    when (problem.type) {
        SignInMethodsProblemTypes.LAST_SECOND_FACTOR -> {
            SignInMethodsRefusal.LastSecondFactor
        }

        SignInMethodsProblemTypes.LAST_SIGN_IN_METHOD -> {
            SignInMethodsRefusal.LastSignInMethod
        }

        SignInMethodsProblemTypes.PASSWORD_REJECTED -> {
            SignInMethodsRefusal.PasswordRejected(
                PasswordRejection.entries.filterTo(mutableSetOf()) { it.reason in problem.reasons },
            )
        }

        SignInMethodsProblemTypes.SECOND_FACTOR_FAILED -> {
            SignInMethodsRefusal.SecondFactorFailed(
                if ("enrolment-expired" in problem.reasons) SecondFactorFailure.EnrolmentExpired else SecondFactorFailure.WrongCode,
            )
        }

        else -> {
            null
        }
    }
