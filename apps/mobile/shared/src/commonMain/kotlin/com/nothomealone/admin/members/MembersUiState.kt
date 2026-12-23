package com.nothomealone.admin.members

import com.nothomealone.admin.AddMemberChoices
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.Invitation
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_remove_done
import com.nothomealone.resources.accounts_members_invitations_revoke_gone
import com.nothomealone.resources.accounts_members_invitations_send_again_email_not_set
import com.nothomealone.resources.accounts_members_invitations_send_again_no_email
import com.nothomealone.resources.accounts_members_mobile_link_copied
import com.nothomealone.resources.accounts_members_mobile_sent_again
import com.nothomealone.resources.accounts_members_mobile_taken_back
import com.nothomealone.settings.failureText
import com.nothomealone.text.ResourceText
import com.nothomealone.ui.components.SECTION_ROWS_SHOWN

data class MembersUiState(
    val viewerId: String? = null,
    val addChoices: AddMemberChoices = AddMemberChoices.none,
    /** Family and modules opens from the options, for whom Settings offers it too. */
    val mayOpenFamily: Boolean = false,
    /** The family's name; null while it has none. */
    val familyName: String? = null,
    val members: LoadState<List<AdminMember>> = LoadState.Loading,
    /** The open invitations; null for anyone but an admin. */
    val invitations: LoadState<List<Invitation>>? = null,
    /** The family's language, which an invitation's email is in unless another is chosen; null while unknown. */
    val familyLanguage: String? = null,
    /** The form that adds a member, while open. */
    val addForm: AddMemberForm? = null,
    /** The link just made, until its panel closes. */
    val issued: IssuedLinkShown? = null,
    /** "Take the invitation back?" is asked. */
    val confirmingRevoke: Invitation? = null,
    /** The invitations being sent again. */
    val sending: Set<String> = emptySet(),
    val offline: Boolean = false,
) {
    /** The family as loaded; empty until then. */
    val family: List<AdminMember> get() = (members as? LoadState.Content)?.data.orEmpty()

    val openInvitations: List<Invitation> get() = (invitations as? LoadState.Content)?.data.orEmpty()

    val invitationsFailed: Boolean get() = invitations is LoadState.Error

    /** The viewer is the family's only member. */
    val onlyYou: Boolean get() = family.singleOrNull()?.id == viewerId && viewerId != null

    /** Parents and Children get sections of their own once one for the whole family would fold. */
    val manyMembers: Boolean get() = family.size > SECTION_ROWS_SHOWN

    /** What the status line speaks of: the members, or the invitations when only they couldn't be loaded again. */
    val loaded: LoadState<*>
        get() {
            val stale = (invitations as? LoadState.Content)?.takeIf { it.staleError != null }
            return if (stale != null && (members as? LoadState.Content)?.staleError == null) stale else members
        }
}

/** A snackbar on Members. */
sealed interface MembersNotice {
    /** The link was copied, where Android doesn't say so itself. */
    data object LinkCopied : MembersNotice

    /** Sent again, with a new link. */
    data class Sent(
        val email: String,
    ) : MembersNotice

    /** Send again with no mail server set up. */
    data object EmailNotSet : MembersNotice

    /** Send again on an invitation without an email. */
    data object NoEmail : MembersNotice

    /** The invitation was already used, taken back or expired: it leaves the list. */
    data object InvitationGone : MembersNotice

    data object Revoked : MembersNotice

    /** The member's page removed them. */
    data class Removed(
        val name: String,
    ) : MembersNotice

    /** The server refused otherwise, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : MembersNotice
}

/** What the screen says of [notice]. */
internal fun noticeText(notice: MembersNotice): ResourceText =
    when (notice) {
        MembersNotice.LinkCopied -> {
            ResourceText.Single(Res.string.accounts_members_mobile_link_copied)
        }

        is MembersNotice.Sent -> {
            ResourceText.Single(Res.string.accounts_members_mobile_sent_again, listOf(ResourceText.Plain(notice.email)))
        }

        MembersNotice.EmailNotSet -> {
            ResourceText.Single(Res.string.accounts_members_invitations_send_again_email_not_set)
        }

        MembersNotice.NoEmail -> {
            ResourceText.Single(Res.string.accounts_members_invitations_send_again_no_email)
        }

        MembersNotice.InvitationGone -> {
            ResourceText.Single(Res.string.accounts_members_invitations_revoke_gone)
        }

        MembersNotice.Revoked -> {
            ResourceText.Single(Res.string.accounts_members_mobile_taken_back)
        }

        is MembersNotice.Removed -> {
            ResourceText.Single(Res.string.accounts_member_remove_done, listOf(ResourceText.Plain(notice.name)))
        }

        is MembersNotice.Failed -> {
            ResourceText.Single(failureText(notice.cause))
        }
    }
