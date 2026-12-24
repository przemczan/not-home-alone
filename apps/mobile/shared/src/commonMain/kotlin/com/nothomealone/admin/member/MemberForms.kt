package com.nothomealone.admin.member

import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.MemberProfileChange
import com.nothomealone.data.api.FieldChange
import com.nothomealone.profile.Birthday
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.settings.signinmethods.data.passwordLengthRejection

/** The member's profile as edited, all saved together. */
data class MemberProfileForm(
    val displayName: String,
    val username: String,
    val colour: String,
    val birthday: Birthday?,
    val saving: Boolean = false,
    /** Another member has the username as it is. */
    val usernameTaken: Boolean = false,
) {
    val displayNameValid: Boolean get() = displayName.trim().length in 1..DISPLAY_NAME_MAX_LENGTH

    val usernameValid: Boolean
        get() = username.trim().length in USERNAME_MIN_LENGTH..USERNAME_MAX_LENGTH && USERNAME_PATTERN.matches(username.trim())

    val valid: Boolean get() = displayNameValid && usernameValid && !usernameTaken

    fun differsFrom(member: AdminMember): Boolean = changeFrom(member) != MemberProfileChange()

    /** Only the fields that differ from [saved]. */
    fun changeFrom(saved: AdminMember): MemberProfileChange =
        MemberProfileChange(
            displayName = displayName.trim().takeIf { it != saved.displayName },
            username = username.trim().takeIf { it != saved.username },
            colour = colour.takeIf { it != saved.colour },
            birthday = if (birthday != saved.birthday) FieldChange(birthday) else null,
        )

    companion object {
        /** The contracts' limits (packages/contracts/src/accounts.ts). */
        const val DISPLAY_NAME_MAX_LENGTH = 60
        const val USERNAME_MIN_LENGTH = 3
        const val USERNAME_MAX_LENGTH = 32
        private val USERNAME_PATTERN = Regex("^[A-Za-z0-9._-]+$")

        fun of(member: AdminMember): MemberProfileForm =
            MemberProfileForm(
                displayName = member.displayName,
                username = member.username,
                colour = member.colour,
                birthday = member.birthday,
            )
    }
}

/** The one-time password chosen for the member, to hand over in person. */
data class OneTimePasswordForm(
    val password: String = "",
    val submitting: Boolean = false,
    /** Submitted once, so the length's error shows. */
    val checked: Boolean = false,
    /** What the server said of the password as it is. */
    val rejections: Set<PasswordRejection> = emptySet(),
) {
    val lengthRejection: PasswordRejection? get() = passwordLengthRejection(password)

    /** The reasons shown under the field. */
    val shownRejections: Set<PasswordRejection>
        get() = if (checked) rejections + setOfNotNull(lengthRejection) else rejections
}
