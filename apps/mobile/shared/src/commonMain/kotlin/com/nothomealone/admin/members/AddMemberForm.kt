package com.nothomealone.admin.members

import com.nothomealone.admin.AddMemberChoices
import com.nothomealone.admin.data.INVITATION_LIFETIMES_IN_DAYS
import com.nothomealone.auth.MemberRole
import com.nothomealone.text.foldForSearch

/** The two ways to join. */
enum class AddWay { Invite, Create }

/** What the form that adds a member holds: the way chosen, both ways' fields, and what the server said of them. */
data class AddMemberForm(
    val choices: AddMemberChoices,
    val way: AddWay,
    val inviteRole: MemberRole = MemberRole.Parent,
    val lifetimeInDays: Int = INVITATION_LIFETIMES_IN_DAYS[1],
    val email: String = "",
    /** `en` or `pl`; null for the family's. */
    val language: String? = null,
    val displayName: String = "",
    val username: String = "",
    val createRole: MemberRole = MemberRole.Child,
    /** The username was typed, so it no longer follows the name. */
    val usernameTyped: Boolean = false,
    /** Submitted once, so the fields' own errors show. */
    val checked: Boolean = false,
    val submitting: Boolean = false,
    /** `username-taken` for the username as it is. */
    val usernameTaken: UsernameError.Taken? = null,
    /** `validation-failed` for the email as it is. */
    val emailRefused: Boolean = false,
    /** Why the server refused, for the form as a whole. */
    val error: AddMemberError? = null,
) {
    /** A Parent who isn't an admin adds only a Child. */
    val childOnly: Boolean get() = !choices.invite && choices.createRoles == listOf(MemberRole.Child)

    val trimmedEmail: String get() = email.trim().lowercase()

    val emailValid: Boolean get() = trimmedEmail.isEmpty() || EMAIL_PATTERN.matches(trimmedEmail)

    val displayNameValid: Boolean get() = displayName.trim().length in 1..DISPLAY_NAME_MAX_LENGTH

    val usernameValid: Boolean
        get() = username.trim().length in USERNAME_MIN_LENGTH..USERNAME_MAX_LENGTH && USERNAME_PATTERN.matches(username.trim())

    val emailError: Boolean get() = (checked && !emailValid) || emailRefused

    val displayNameError: Boolean get() = checked && !displayNameValid

    val usernameError: UsernameError? get() = if (checked && !usernameValid) UsernameError.Invalid else usernameTaken

    val valid: Boolean
        get() =
            when (way) {
                AddWay.Invite -> emailValid
                AddWay.Create -> displayNameValid && usernameValid
            }

    private val entered: List<Any?>
        get() = listOf(inviteRole, lifetimeInDays, trimmedEmail, language, displayName, username, createRole)

    /** Whether anything was entered since the form was as [opened]; looking at the other way changes nothing. */
    fun changedSince(opened: AddMemberForm): Boolean = entered != opened.entered

    /** The username follows the name until it is typed itself. */
    fun withDisplayName(name: String): AddMemberForm =
        copy(displayName = name, username = if (usernameTyped) username else usernameFrom(name))

    fun withUsername(typed: String): AddMemberForm = copy(username = typed, usernameTyped = typed.isNotEmpty())

    companion object {
        /** The contracts' limits (packages/contracts/src/accounts.ts). */
        const val DISPLAY_NAME_MAX_LENGTH = 60
        const val USERNAME_MIN_LENGTH = 3
        const val USERNAME_MAX_LENGTH = 32
        private val USERNAME_PATTERN = Regex("^[A-Za-z0-9._-]+$")
        private val EMAIL_PATTERN = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")
    }
}

sealed interface UsernameError {
    data object Invalid : UsernameError

    /** Someone has it already; [suggestion] is one nobody known has. */
    data class Taken(
        val suggestion: String,
    ) : UsernameError
}

/** Why the server refused to add a member, said under the fields. */
sealed interface AddMemberError {
    /** "Only an admin can invite." */
    data object InviteForbidden : AddMemberError

    /** "You can't add this member." */
    data object AddForbidden : AddMemberError

    data class Failed(
        val cause: Exception,
    ) : AddMemberError
}

/** A username for someone called [name]: "Łucja Nowak" as "lucja.nowak". */
internal fun usernameFrom(name: String): String =
    foldForSearch(name.trim())
        .replace(Spaces, ".")
        .replace(NotInUsernames, "")
        .take(AddMemberForm.USERNAME_MAX_LENGTH)
        .trim('.')

/** The first username like the taken [username] that isn't among those [known]: "jan2" for "jan". */
internal fun freeUsername(
    username: String,
    known: Collection<String>,
): String {
    val taken = known.map { it.lowercase() }.toSet() + username.lowercase()
    val base = username.trimEnd(Char::isDigit).ifEmpty { username }
    return generateSequence(2) { it + 1 }
        .map { number -> base.take(AddMemberForm.USERNAME_MAX_LENGTH - number.toString().length) + number }
        .first { it.lowercase() !in taken }
}

private val Spaces = Regex("\\s+")
private val NotInUsernames = Regex("[^a-z0-9._-]")
