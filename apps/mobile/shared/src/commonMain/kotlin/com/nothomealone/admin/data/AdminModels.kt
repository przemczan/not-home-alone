package com.nothomealone.admin.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.data.api.FieldChange
import com.nothomealone.members.MemberState
import com.nothomealone.profile.Birthday
import kotlin.time.Instant

/** A member as the admin screens show them (design 14.1 and 14.4): the list's row and the member page's header. */
data class AdminMember(
    val id: String,
    val username: String,
    val displayName: String,
    val role: MemberRole,
    val isAdmin: Boolean,
    val state: MemberState,
    /** Their colour: one of [com.nothomealone.profile.memberColours] by name, such as `teal`, or a `#rrggbb` they picked. */
    val colour: String,
    /** Where their photo loads from, a whole URL; null shows their initials. */
    val avatarUrl: String?,
    val birthday: Birthday?,
)

/** A member's profile as a Parent or an admin edits it (design 14.4): the member and the email they set themselves. */
data class MemberProfile(
    val member: AdminMember,
    /** Their confirmed email, theirs alone to change; null for a member without one. */
    val email: String?,
)

/** One change to a member's profile (design 14.4); a field left null stays as it is. */
data class MemberProfileChange(
    val displayName: String? = null,
    val username: String? = null,
    /** One of [com.nothomealone.profile.memberColours] by name, or a `#rrggbb` they picked. */
    val colour: String? = null,
    /** A change of the birthday, to none when its value is null. */
    val birthday: FieldChange<Birthday>? = null,
)

/** An open invitation (design 14.3): the link itself is never shown again, as only its hash is kept. */
data class Invitation(
    val id: String,
    /** The role whoever joins with it gets. */
    val role: MemberRole,
    /** The id of the member who made it; null when they were removed since. */
    val createdBy: String?,
    val createdAt: Instant,
    val expiresAt: Instant,
    /** The address the link was emailed to, which "Send again" emails once more; null for none. */
    val email: String?,
    /** The language the email is written in, `en` or `pl`; null for the family's. */
    val language: String?,
    val emailedAt: Instant?,
)

/** "Create invitation" (design 14.2). */
data class NewInvitation(
    val role: MemberRole,
    /** 1, 7 or 30, as [INVITATION_LIFETIMES_IN_DAYS] offers. */
    val lifetimeInDays: Int,
    val email: String? = null,
    /** `en` or `pl`, the email's language; null for the family's. */
    val language: String? = null,
)

/** How long an invitation's link works, in days, as the web offers them; the second is chosen first. */
val INVITATION_LIFETIMES_IN_DAYS: List<Int> = listOf(1, 7, 30)

/** "Create the account" (design 14.2). */
data class NewMember(
    val displayName: String,
    val username: String,
    val role: MemberRole,
)

/** A link shown only this once (design 14.9): an invitation's, or a member's set-up link. */
data class IssuedLink(
    val url: String,
    val expiresAt: Instant,
)

/** A link to join made, or emailed again (design 14.9): the invitation, its new link and what became of the email. */
data class IssuedInvitation(
    val invitation: Invitation,
    val link: IssuedLink,
    val email: InvitationEmail,
)

/** What became of an invitation's email, as 14.9's notice says it. */
sealed interface InvitationEmail {
    /** The invitation has no email. */
    data object None : InvitationEmail

    /** "Sent to {{email}}." */
    data object Sent : InvitationEmail

    /** "No mail server is set up, so copy the link and hand it over." */
    data object NotSet : InvitationEmail

    /** The mail server didn't take it, for [reason]. */
    data class Failed(
        val reason: EmailFailure,
    ) : InvitationEmail
}

enum class EmailFailure { ConnectionFailed, AuthenticationFailed, Rejected }

/** A member made with "Create the account", and the set-up link they choose a password with (design 14.9). */
data class AddedMember(
    val member: AdminMember,
    val setupLink: IssuedLink,
)

/** What a member may do in a module (modules 0010). */
enum class ModulePermission { Edit, View, None }

/** A member's permission on one module (design 14.5), and their role's default it starts from. */
data class MemberPermission(
    val moduleKey: String,
    val permission: ModulePermission,
    val roleDefault: ModulePermission,
    /** "Differs from default": set for this member rather than following [roleDefault]. */
    val overridden: Boolean,
)

/** A module as Settings › Modules switches it (design 14.8). */
data class ModuleSwitch(
    val key: String,
    val on: Boolean,
    /** The keys of the modules it needs on (modules 0016). */
    val requires: List<String>,
    /** The viewer's own permission on it. */
    val permission: ModulePermission,
)

/** Settings › Family (design 14.7). */
data class FamilySettings(
    /** Null or empty, the app shows NotHomeAlone. */
    val name: String?,
    /** An IANA zone, such as `Europe/Warsaw`. */
    val timeZone: String,
)

/** The longest family name the server takes (packages/contracts/src/family-settings.ts). */
const val FAMILY_NAME_MAX_LENGTH = 60
