package com.nothomealone.admin.members

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.roleName
import com.nothomealone.admin.untilText
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MemberState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_invitations_link_title
import com.nothomealone.resources.accounts_members_mobile_admin
import com.nothomealone.resources.accounts_members_mobile_as_child_until
import com.nothomealone.resources.accounts_members_mobile_as_parent_until
import com.nothomealone.resources.accounts_members_mobile_children
import com.nothomealone.resources.accounts_members_mobile_disabled
import com.nothomealone.resources.accounts_members_mobile_empty_text
import com.nothomealone.resources.accounts_members_mobile_empty_text_child
import com.nothomealone.resources.accounts_members_mobile_empty_title
import com.nothomealone.resources.accounts_members_mobile_invitations_not_loaded
import com.nothomealone.resources.accounts_members_mobile_invited
import com.nothomealone.resources.accounts_members_mobile_not_loaded
import com.nothomealone.resources.accounts_members_mobile_not_set_up
import com.nothomealone.resources.accounts_members_mobile_parents
import com.nothomealone.resources.accounts_members_mobile_tap_to_try_again
import com.nothomealone.resources.accounts_members_mobile_you
import com.nothomealone.resources.calendar_screens_load_failed_text
import com.nothomealone.resources.common_settings_sections_family
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_mail
import com.nothomealone.resources.ic_users
import com.nothomealone.settings.PhoneClock
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.stringResource

/** A row of the list, of whichever section. */
internal sealed interface MembersItem {
    val key: String

    data class Person(
        val member: AdminMember,
    ) : MembersItem {
        override val key get() = member.id
    }

    data class Invited(
        val invitation: Invitation,
    ) : MembersItem {
        override val key get() = invitation.id
    }

    /** In the invitations' place when they couldn't be loaded. */
    data object InvitationsFailed : MembersItem {
        override val key get() = "invitations-failed"
    }
}

@Composable
internal fun MembersList(
    uiState: MembersUiState,
    clock: PhoneClock,
    padding: PaddingValues,
    onOpen: (MembersItem) -> Unit,
) {
    val row: @Composable (MembersItem) -> Unit = { MembersItemRow(it, uiState.viewerId, clock, onClick = { onOpen(it) }) }
    val sections = membersSections(uiState)
    when (uiState.members) {
        LoadState.Loading -> {
            LoadingRows()
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_users,
                title = stringResource(Res.string.accounts_members_mobile_not_loaded),
                text = stringResource(Res.string.calendar_screens_load_failed_text),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            if (uiState.onlyYou && sections.size == 1) {
                Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                    sections.forEach { section ->
                        section.title?.let { SectionTitle(it) }
                        section.rows.forEach { row(it) }
                    }
                    // Until the invitations load, somebody may be invited already.
                    if (uiState.invitations != LoadState.Loading) NobodyElse(mayInvite = uiState.addChoices.invite)
                }
            } else {
                SectionedList(sections = sections, keyOf = MembersItem::key, padding = padding, row = row)
            }
        }
    }
}

@Composable
private fun NobodyElse(mayInvite: Boolean) =
    EmptyMessage(
        icon = Res.drawable.ic_users,
        title = stringResource(Res.string.accounts_members_mobile_empty_title),
        text =
            stringResource(
                if (mayInvite) Res.string.accounts_members_mobile_empty_text else Res.string.accounts_members_mobile_empty_text_child,
            ),
        roomAbove = NhaSpacing.space14,
    )

/** The family, then who is invited; with many members, who is invited first, then Parents and Children, each counted. */
@Composable
private fun membersSections(uiState: MembersUiState): List<RowsSection<MembersItem>> {
    val many = uiState.manyMembers
    val invitations =
        if (uiState.invitationsFailed) {
            listOf(MembersItem.InvitationsFailed)
        } else {
            uiState.openInvitations.map(MembersItem::Invited)
        }
    val invited =
        RowsSection<MembersItem>(
            key = "invited",
            title = stringResource(Res.string.accounts_members_mobile_invited),
            rows = invitations,
            count = invitations.size.takeIf { many && !uiState.invitationsFailed },
        )
    if (!many) {
        val title = stringResource(Res.string.common_settings_sections_family)
        return listOf(
            RowsSection<MembersItem>("family", title, uiState.family.map(MembersItem::Person)),
            invited,
        ).filter { it.rows.isNotEmpty() }
    }
    val (parents, children) = uiState.family.partition { it.role == MemberRole.Parent }
    return listOf(
        invited,
        membersSection("parents", stringResource(Res.string.accounts_members_mobile_parents), parents),
        membersSection("children", stringResource(Res.string.accounts_members_mobile_children), children),
    )
}

private fun membersSection(
    key: String,
    title: String,
    members: List<AdminMember>,
): RowsSection<MembersItem> = RowsSection(key, title, members.map(MembersItem::Person), count = members.size)

@Composable
internal fun MembersItemRow(
    item: MembersItem,
    viewerId: String?,
    clock: PhoneClock,
    onClick: () -> Unit,
) = when (item) {
    is MembersItem.Person -> {
        MemberRow(item.member, isYou = item.member.id == viewerId, onClick = onClick)
    }

    is MembersItem.Invited -> {
        InvitationRow(item.invitation, clock, onClick)
    }

    MembersItem.InvitationsFailed -> {
        ScreenRow(
            title = stringResource(Res.string.accounts_members_mobile_invitations_not_loaded),
            supporting = stringResource(Res.string.accounts_members_mobile_tap_to_try_again),
            lead = { LeadTile(Res.drawable.ic_mail) },
            wrap = largeText,
            onClick = onClick,
        )
    }
}

/** A member under their name: "Parent · admin · you", and whether they can't sign in. */
@Composable
private fun MemberRow(
    member: AdminMember,
    isYou: Boolean,
    onClick: () -> Unit,
) = ScreenRow(
    title = member.displayName,
    supporting =
        listOfNotNull(
            roleName(member.role),
            if (member.isAdmin) stringResource(Res.string.accounts_members_mobile_admin) else null,
            if (isYou) stringResource(Res.string.accounts_members_mobile_you) else null,
            when (member.state) {
                MemberState.SetupPending -> stringResource(Res.string.accounts_members_mobile_not_set_up)
                MemberState.Disabled -> stringResource(Res.string.accounts_members_mobile_disabled)
                MemberState.Active, MemberState.Removed -> null
            },
        ).joinToString(" · "),
    emphasis = if (member.state == MemberState.Disabled) RowEmphasis.Off else RowEmphasis.Plain,
    lead = {
        Avatar(
            name = member.displayName,
            color = memberColor(member.colour),
            photoUrl = member.avatarUrl,
            // The row says the name already.
            modifier = Modifier.clearAndSetSemantics {},
        )
    },
    trailing = { ListRowChevron() },
    wrap = largeText,
    onClick = onClick,
)

/** Whom it was emailed to, or that it is only a link, the role it gives and until when it works. */
@Composable
private fun InvitationRow(
    invitation: Invitation,
    clock: PhoneClock,
    onClick: () -> Unit,
) = ScreenRow(
    title = invitationTitle(invitation),
    supporting =
        stringResource(
            when (invitation.role) {
                MemberRole.Parent -> Res.string.accounts_members_mobile_as_parent_until
                MemberRole.Child -> Res.string.accounts_members_mobile_as_child_until
            },
            untilText(invitation.expiresAt, clock),
        ),
    lead = { LeadTile(if (invitation.email != null) Res.drawable.ic_mail else Res.drawable.ic_link) },
    trailing = { ListRowChevron() },
    wrap = largeText,
    onClick = onClick,
)

@Composable
internal fun invitationTitle(invitation: Invitation): String =
    invitation.email ?: stringResource(Res.string.accounts_members_invitations_link_title)
