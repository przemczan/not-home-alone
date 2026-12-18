package com.nothomealone.admin.data

import com.nothomealone.data.api.ApiProblemException

/**
 * Why the server refused an admin change (packages/contracts/src/problem.ts), each of which the screens explain
 * in the web's words. Any other problem is the common error's.
 */
sealed interface AdminRefusal {
    /** `username-taken`: "That username is taken." under the field. */
    data object UsernameTaken : AdminRefusal

    /** `validation-failed`: a field the server refused, which stays in the form. */
    data object Invalid : AdminRefusal

    /** `forbidden`: the viewer may not make this change, such as a Parent on another Parent. */
    data object Forbidden : AdminRefusal

    /**
     * `not-found`: what the change was on is gone. For an invitation, "That invitation was already used, revoked or
     * expired.", and it leaves the list; for a member, they were removed.
     */
    data object NotFound : AdminRefusal

    /** `last-admin`: the family's last admin can't stop being one, nor be disabled or removed. */
    data object LastAdmin : AdminRefusal

    /** `last-sign-in-method`: unlinking a member's only way to sign in. */
    data object LastSignInMethod : AdminRefusal

    /** `module-not-found`: a permission on a module the instance doesn't have. */
    data object ModuleNotFound : AdminRefusal

    /** `module-requires-module`: switching on a module whose required [moduleKeys] are off: "Switch on {{modules}} first." */
    data class ModuleRequiresModule(
        val moduleKeys: List<String>,
    ) : AdminRefusal

    /** `invitation-has-no-email`: "Send again" on an invitation without an email. */
    data object InvitationHasNoEmail : AdminRefusal

    /** `email-not-set`: "Send again" while no mail server is set up. */
    data object EmailNotSet : AdminRefusal
}

object AdminProblemTypes {
    const val USERNAME_TAKEN = "/problems/username-taken"
    const val VALIDATION_FAILED = "/problems/validation-failed"
    const val FORBIDDEN = "/problems/forbidden"
    const val NOT_FOUND = "/problems/not-found"
    const val LAST_ADMIN = "/problems/last-admin"
    const val LAST_SIGN_IN_METHOD = "/problems/last-sign-in-method"
    const val MODULE_NOT_FOUND = "/problems/module-not-found"
    const val MODULE_REQUIRES_MODULE = "/problems/module-requires-module"
    const val INVITATION_HAS_NO_EMAIL = "/problems/invitation-has-no-email"
    const val EMAIL_NOT_SET = "/problems/email-not-set"
}

/** The refusal this problem names, or null for any other problem. */
fun ApiProblemException.toAdminRefusal(): AdminRefusal? =
    when (problem.type) {
        AdminProblemTypes.USERNAME_TAKEN -> AdminRefusal.UsernameTaken
        AdminProblemTypes.VALIDATION_FAILED -> AdminRefusal.Invalid
        AdminProblemTypes.FORBIDDEN -> AdminRefusal.Forbidden
        AdminProblemTypes.NOT_FOUND -> AdminRefusal.NotFound
        AdminProblemTypes.LAST_ADMIN -> AdminRefusal.LastAdmin
        AdminProblemTypes.LAST_SIGN_IN_METHOD -> AdminRefusal.LastSignInMethod
        AdminProblemTypes.MODULE_NOT_FOUND -> AdminRefusal.ModuleNotFound
        AdminProblemTypes.MODULE_REQUIRES_MODULE -> AdminRefusal.ModuleRequiresModule(problem.reasons)
        AdminProblemTypes.INVITATION_HAS_NO_EMAIL -> AdminRefusal.InvitationHasNoEmail
        AdminProblemTypes.EMAIL_NOT_SET -> AdminRefusal.EmailNotSet
        else -> null
    }
